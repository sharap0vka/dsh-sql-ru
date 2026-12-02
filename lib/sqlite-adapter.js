import { fork } from 'node:child_process';
import path from 'node:path';
import { serialize } from 'node:v8';
// Idle adapters must not keep the host alive; still kill their children on a normal host exit.
const children = new Set();
process.once('exit', () => { for (const child of children)
    child.kill('SIGKILL'); });
function errorWithCode(message, code) {
    return Object.assign(new Error(message), { code });
}
/** One persistent SQLite connection per child; cancellation ends actual native work. */
export class SqliteAdapter {
    readOnly;
    engine = 'sqlite';
    file;
    queue = [];
    active;
    running;
    nextId = 0;
    closed = false;
    memoryInvalid = false;
    closing;
    constructor(file, readOnly = false) {
        this.readOnly = readOnly;
        this.file = file === ':memory:' ? file : path.resolve(file);
    }
    memoryError() {
        return errorWithCode('Подключение SQLite :memory: стало недействительным из-за прерывания или завершения процесса: данные в памяти и незафиксированные транзакции потеряны; создайте подключение заново.', 'SQLITE_MEMORY_INVALIDATED');
    }
    finish(request, error, value) {
        if (request.settled)
            return;
        request.settled = true;
        request.cleanup();
        if (this.active === request)
            this.active = undefined;
        else
            this.queue = this.queue.filter(item => item !== request);
        if (error !== undefined)
            request.reject(error);
        else
            request.resolve(value);
    }
    interruptionError(request, reason) {
        if (request.method !== 'exec')
            return reason;
        return Object.assign(new Error((reason instanceof Error ? reason.message : String(reason)) + ' Результат выполнения SQLite мог быть зафиксирован; подключение сброшено, незафиксированные транзакции будут откачены — проверьте результат и повторите.', { cause: reason }), { name: reason instanceof Error ? reason.name : 'AbortError', code: reason?.code, sqliteOutcome: 'unknown' });
    }
    cancel(request, reason) {
        if (request.settled)
            return;
        if (this.active !== request) {
            this.finish(request, reason);
            return;
        }
        if (request.cancelled !== undefined)
            return;
        request.cancelled = this.interruptionError(request, reason);
        const running = request.process;
        if (running)
            this.stop(running);
        else {
            this.finish(request, reason);
            this.pump();
        }
    }
    stop(running) {
        if (running.stopping)
            return;
        running.stopping = true;
        running.child.ref();
        running.child.channel?.ref();
        running.child.kill('SIGKILL');
    }
    start() {
        const options = {
            execArgv: [], serialization: 'advanced', windowsHide: true,
            stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
            env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
        };
        const child = fork(new URL('./sqlite-process.js', import.meta.url), [], options);
        let resolveClosed;
        const running = { child, closed: new Promise(resolve => { resolveClosed = resolve; }), stopping: false, ready: false };
        this.running = running;
        children.add(child);
        child.on('error', error => { running.error = error; this.stop(running); });
        child.on('close', (code, signal) => {
            children.delete(child);
            if (this.running === running)
                this.running = undefined;
            // A terminated memory connection must never silently reopen as an empty database.
            if (this.file === ':memory:' && !this.closed)
                this.memoryInvalid = true;
            resolveClosed();
            // Queued operations belong to the previous session (including open transactions).
            // Never replay them on a fresh connection, where writes could become autocommit.
            const reset = errorWithCode('Подключение SQLite прервано: сессия и незафиксированные транзакции сброшены; операции в очереди не выполнялись — проверьте базу данных и повторите запрос.', 'SQLITE_CONNECTION_RESET');
            for (const request of [...this.queue])
                this.finish(request, this.memoryInvalid ? this.memoryError() : reset);
            if (this.active?.process === running) {
                const request = this.active;
                this.finish(request, request.cancelled ?? this.interruptionError(request, running.error ?? errorWithCode('Процесс выполнения SQLite завершился (' + String(signal ?? code) + '), подключение сброшено, незафиксированные транзакции откачены.', 'SQLITE_PROCESS_EXITED')));
            }
            this.pump();
        });
        child.on('message', (message) => {
            if (message?.type === 'ready') {
                running.ready = true;
                return;
            }
            const request = this.active;
            if (message?.type !== 'result' || request?.process !== running || message.id !== request.id || request.cancelled !== undefined || running.stopping)
                return;
            if (message.error) {
                const error = Object.assign(new Error(message.error.message), message.error);
                // Initialization failures cannot leave an unusable idle process behind.
                if (!running.ready) {
                    request.cancelled = error;
                    this.stop(running);
                    return;
                }
                this.finish(request, error);
            }
            else
                this.finish(request, undefined, message.value);
            child.unref();
            child.channel?.unref();
            this.pump();
        });
        return running;
    }
    pump() {
        if (this.active || this.closed || this.running?.stopping)
            return;
        if (this.memoryInvalid) {
            for (const request of [...this.queue])
                this.finish(request, this.memoryError());
            return;
        }
        const request = this.queue.shift();
        if (!request)
            return;
        this.active = request;
        try {
            const running = this.running ?? this.start();
            request.process = running;
            running.child.ref();
            running.child.channel?.ref();
            running.child.send({ type: 'request', id: request.id, method: request.method, args: request.args, file: this.file, readOnly: this.readOnly }, error => {
                if (error && this.active === request)
                    this.cancel(request, error);
            });
        }
        catch (error) {
            if (request.process)
                this.cancel(request, error);
            else {
                this.finish(request, error);
                this.pump();
            }
        }
    }
    async request(method, args, signal, timeoutMs) {
        signal?.throwIfAborted();
        if (this.closed)
            return Promise.reject(errorWithCode('Подключение SQLite закрыто', 'SQLITE_CLOSED'));
        if (this.memoryInvalid)
            return Promise.reject(this.memoryError());
        // A local IPC encoding error did not execute SQL and must not discard the connection.
        try {
            serialize(args);
        }
        catch (error) {
            return Promise.reject(error);
        }
        return new Promise((resolve, reject) => {
            let timer;
            const onAbort = () => this.cancel(request, signal.reason ?? new DOMException('The operation was aborted', 'AbortError'));
            const request = {
                id: ++this.nextId, method, args, resolve, reject,
                cleanup: () => { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); },
            };
            signal?.addEventListener('abort', onAbort, { once: true });
            if (typeof timeoutMs === 'number' && Number.isFinite(timeoutMs) && Math.round(timeoutMs) > 0) {
                timer = setTimeout(() => this.cancel(request, Object.assign(new Error('SQLite operation timed out; its connection was reset.'), { name: 'TimeoutError', code: 'SQLITE_TIMEOUT' })), Math.min(2_147_483_647, Math.round(timeoutMs)));
            }
            this.queue.push(request);
            this.pump();
        });
    }
    listTables(signal, schema) { return this.request('listTables', [schema], signal); }
    describeTable(table, signal) { return this.request('describeTable', [table], signal); }
    describeTableDetail(table, signal) { return this.request('describeTableDetail', [table], signal); }
    query(sql, limit, signal, options) { return this.request('query', [sql, limit, { params: options?.params }], signal, options?.timeoutMs); }
    exec(sql, signal, options) {
        if (this.readOnly)
            return Promise.reject(new Error('Текущая конфигурация readOnly=true, запись в базу данных запрещена.'));
        return this.request('exec', [sql, { params: options?.params }], signal, options?.timeoutMs);
    }
    ping(signal) { return this.request('ping', [], signal); }
    close() {
        if (this.closing)
            return this.closing;
        this.closed = true;
        const error = errorWithCode('Подключение SQLite закрыто', 'SQLITE_CLOSED');
        for (const request of [...this.queue])
            this.finish(request, error);
        const running = this.running;
        if (!running)
            return this.closing = Promise.resolve();
        running.child.ref();
        running.child.channel?.ref();
        if (this.active)
            this.cancel(this.active, error);
        else {
            running.stopping = true;
            try {
                running.child.send({ type: 'close' }, error => { if (error)
                    running.child.kill('SIGKILL'); });
            }
            catch {
                running.child.kill('SIGKILL');
            }
        }
        const timer = setTimeout(() => running.child.kill('SIGKILL'), 1000);
        return this.closing = running.closed.finally(() => clearTimeout(timer));
    }
}
