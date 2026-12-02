/**
 * dsh-sql 配置解析：多连接定义、行数上限、只读模式、写审批策略与敏感列脱敏。
 *
 * @module dsh-sql/config
 */
/** 开启 redactColumns: true 时使用的内置敏感列匹配模式（不区分大小写子串匹配）。 */
export const DEFAULT_REDACT_COLUMN_PATTERNS = Object.freeze([
    'password',
    'passwd',
    'pwd',
    'secret',
    'token',
    'api_key',
    'apikey',
    'access_key',
    'private_key',
    'credential',
    'auth_key',
    'session_key',
]);
const ENGINES = ['sqlite', 'mysql', 'postgres'];
const SSL_MODES = ['disable', 'allow', 'prefer', 'require', 'verify-ca', 'verify-full'];
const SSL_MODES_TEXT = SSL_MODES.join(' / ');
const REDACT_REGEX_SYNTAX = /^\/(.*)\/([a-zA-Z]*)$/;
function isPlainObject(value) {
    if (typeof value !== 'object' || value === null || Array.isArray(value))
        return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
}
function isSslMode(value) {
    return SSL_MODES.includes(value);
}
function normalizeSslOption(rawSsl, name) {
    if (typeof rawSsl === 'boolean')
        return rawSsl;
    if (typeof rawSsl === 'string') {
        const mode = rawSsl.trim().toLowerCase();
        if (isSslMode(mode))
            return mode;
        throw new Error('Подключение ' + name + ' — недопустимая конфигурация ssl: строкой поддерживаются только ' + SSL_MODES_TEXT + '.');
    }
    if (isPlainObject(rawSsl)) {
        const out = {};
        for (const key of Object.keys(rawSsl)) {
            if (key !== 'rejectUnauthorized' && key !== 'ca') {
                throw new Error('Подключение ' + name + ' — объект ssl содержит неподдерживаемые поля: ' + key + '.');
            }
        }
        if (rawSsl.rejectUnauthorized !== undefined) {
            if (typeof rawSsl.rejectUnauthorized !== 'boolean') {
                throw new Error('Подключение ' + name + ' — ssl.rejectUnauthorized должен быть логическим значением.');
            }
            out.rejectUnauthorized = rawSsl.rejectUnauthorized;
        }
        if (rawSsl.ca !== undefined) {
            if (typeof rawSsl.ca !== 'string' || rawSsl.ca.trim() === '') {
                throw new Error('Подключение ' + name + ' — ssl.ca должен быть непустой строкой.');
            }
            out.ca = rawSsl.ca;
        }
        return out;
    }
    throw new Error('Подключение ' + name + ' — недопустимая конфигурация ssl: поддерживаются только логическое значение, ' + SSL_MODES_TEXT + ' или объект { rejectUnauthorized, ca }.');
}
function decodeUrlComponentSafe(value, name) {
    try {
        return decodeURIComponent(value);
    }
    catch {
        throw new Error('Подключение ' + name + ' — url содержит недопустимое процентное кодирование, проверьте строку подключения.');
    }
}
function parseUrlSslParams(searchParams, name) {
    let sslModeValue;
    let sslValue;
    for (const [k, v] of searchParams.entries()) {
        const lowerKey = k.toLowerCase();
        if (lowerKey === 'sslmode')
            sslModeValue = v;
        else if (lowerKey === 'ssl')
            sslValue = v;
    }
    if (sslModeValue !== undefined && sslModeValue.trim() !== '') {
        const normalized = sslModeValue.trim().toLowerCase();
        if (isSslMode(normalized))
            return normalized;
        throw new Error('Подключение ' + name + ' — недопустимый параметр sslmode в url: поддерживаются только ' + SSL_MODES_TEXT + '.');
    }
    if (sslValue !== undefined && sslValue.trim() !== '') {
        const normalized = sslValue.trim().toLowerCase();
        if (normalized === 'true' || normalized === '1')
            return true;
        if (normalized === 'false' || normalized === '0')
            return false;
        if (isSslMode(normalized))
            return normalized;
        throw new Error('Подключение ' + name + ' — недопустимый параметр ssl в url: поддерживаются только true / false / 1 / 0 или ' + SSL_MODES_TEXT + '.');
    }
    return undefined;
}
function parseSqliteUrl(trimmedUrl, name) {
    const match = /^(sqlite|file):(.*)$/i.exec(trimmedUrl);
    if (match === null) {
        throw new Error('Подключение ' + name + ' — движок sqlite, url должен начинаться с sqlite: или file:.');
    }
    const rest = match[2];
    const withoutFragment = rest.split('#')[0];
    const queryIndex = withoutFragment.indexOf('?');
    let pathPart = queryIndex === -1 ? withoutFragment : withoutFragment.slice(0, queryIndex);
    if (/^\/\/localhost\//i.test(pathPart)) {
        pathPart = pathPart.slice('//localhost'.length);
    }
    else if (pathPart.startsWith('//')) {
        pathPart = pathPart.slice(2);
    }
    const decoded = decodeUrlComponentSafe(pathPart, name);
    if (decoded.trim() === '' || /[\x00-\x1f\x7f]/.test(decoded)) {
        throw new Error('Подключение ' + name + ' — в url отсутствует корректный путь к файлу SQLite.');
    }
    const normalizedPath = /^\/[A-Za-z]:[\\/]/.test(decoded) ? decoded.slice(1) : decoded;
    if (normalizedPath === '/') {
        throw new Error('Подключение ' + name + ' — в url отсутствует корректный путь к файлу SQLite.');
    }
    if (normalizedPath === '/:memory:' || normalizedPath === ':memory:') {
        return { file: ':memory:' };
    }
    return { file: normalizedPath };
}
function parseConnectionUrl(rawUrl, engine, name) {
    const trimmed = rawUrl.trim();
    if (/[\x00-\x1f\x7f]/.test(trimmed)) {
        throw new Error('Подключение ' + name + ' — недопустимый формат url (не может содержать управляющие символы).');
    }
    if (engine === 'sqlite') {
        return parseSqliteUrl(trimmed, name);
    }
    const schemeMatch = /^([a-z][a-z0-9+.-]*):/i.exec(trimmed);
    if (schemeMatch === null) {
        throw new Error('Подключение ' + name + ' — недопустимый формат url, проверьте протокол, хост и порт.');
    }
    const scheme = schemeMatch[1].toLowerCase();
    if (engine === 'postgres' && scheme !== 'postgres' && scheme !== 'postgresql') {
        throw new Error('Подключение ' + name + ' — движок postgres, url должен начинаться с postgres:// или postgresql://.');
    }
    if (engine === 'mysql' && scheme !== 'mysql') {
        throw new Error('Подключение ' + name + ' — движок mysql, url должен начинаться с mysql://.');
    }
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) {
        throw new Error('Подключение ' + name + ' — недопустимый формат url, используйте ' + engine + '://хост/база данных.');
    }
    let parsed;
    try {
        parsed = new URL(trimmed);
    }
    catch {
        throw new Error('Подключение ' + name + ' — недопустимый формат url, проверьте хост, порт или кодирование учётных данных.');
    }
    const out = {};
    if (parsed.hostname !== '') {
        out.host = parsed.hostname.startsWith('[') && parsed.hostname.endsWith(']')
            ? parsed.hostname.slice(1, -1)
            : parsed.hostname;
    }
    if (parsed.port !== '') {
        const portNum = Number(parsed.port);
        if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
            throw new Error('Подключение ' + name + ' — недопустимый порт в url (требуется целое число 1–65535).');
        }
        out.port = portNum;
    }
    if (parsed.username !== '') {
        out.user = decodeUrlComponentSafe(parsed.username, name);
    }
    if (parsed.password !== '') {
        out.password = decodeUrlComponentSafe(parsed.password, name);
    }
    const rawDb = parsed.pathname.startsWith('/') ? parsed.pathname.slice(1) : parsed.pathname;
    if (rawDb !== '') {
        const decodedDb = decodeUrlComponentSafe(rawDb, name).trim();
        if (decodedDb !== '')
            out.database = decodedDb;
    }
    const urlSsl = parseUrlSslParams(parsed.searchParams, name);
    if (urlSsl !== undefined)
        out.ssl = urlSsl;
    return out;
}
function compileRedactRegex(pattern) {
    const match = REDACT_REGEX_SYNTAX.exec(pattern);
    if (match === null)
        return undefined;
    const [, body, flags] = match;
    if (body === '') {
        throw new Error('redactColumns содержит недопустимое регулярное выражение: ' + pattern + ' (шаблон не может быть пустым).');
    }
    if (/[^iu]/.test(flags)) {
        throw new Error('Недопустимые флаги регулярного выражения redactColumns (поддерживаются только i / u): ' + pattern + '.');
    }
    try {
        return new RegExp(body, flags || 'i');
    }
    catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        throw new Error('redactColumns содержит недопустимое регулярное выражение: ' + pattern + ' (' + detail + ').');
    }
}
function resolveRedactColumns(raw) {
    if (raw === undefined || raw === false)
        return [];
    if (raw === true)
        return [...DEFAULT_REDACT_COLUMN_PATTERNS];
    if (!Array.isArray(raw)) {
        throw new Error('redactColumns должен быть логическим значением или непустым массивом строк.');
    }
    const resolved = [];
    const seen = new Set();
    for (const item of raw) {
        if (typeof item !== 'string' || item.trim() === '') {
            throw new Error('redactColumns должен быть логическим значением или непустым массивом строк.');
        }
        const trimmed = item.trim();
        compileRedactRegex(trimmed);
        if (!seen.has(trimmed)) {
            seen.add(trimmed);
            resolved.push(trimmed);
        }
    }
    return resolved;
}
/**
 * 根据脱敏模式列表匹配结果列，返回命中的 0-based 列下标集合。
 * 支持 `/pattern/`、`/pattern/flags`（允许 `i` / `u` 标志）正则以及不区分大小写的子串匹配。
 */
export function matchRedactedColumns(columns, patterns) {
    const matched = new Set();
    if (patterns.length === 0 || columns.length === 0)
        return matched;
    const matchers = [];
    for (const raw of patterns) {
        if (typeof raw !== 'string')
            continue;
        const trimmed = raw.trim();
        if (trimmed === '')
            continue;
        const regex = compileRedactRegex(trimmed);
        if (regex !== undefined) {
            matchers.push({ regex });
        }
        else {
            matchers.push({ needle: trimmed.toLowerCase() });
        }
    }
    if (matchers.length === 0)
        return matched;
    for (let i = 0; i < columns.length; i++) {
        const col = columns[i];
        let lowerCol;
        for (const matcher of matchers) {
            if ('regex' in matcher) {
                if (matcher.regex.test(col)) {
                    matched.add(i);
                    break;
                }
            }
            else {
                lowerCol ??= col.toLowerCase();
                if (lowerCol.includes(matcher.needle)) {
                    matched.add(i);
                    break;
                }
            }
        }
    }
    return matched;
}
/** 连接密码环境变量名：DSH_SQL_PASSWORD_<NAME 大写>。 */
export function passwordEnvName(name) {
    return 'DSH_SQL_PASSWORD_' + name.toUpperCase().replace(/[^A-Z0-9_]/g, '_');
}
/**
 * 解析并校验配置；无连接时给一个内存 SQLite 兜底连接。
 */
export function resolveConfig(config, env = process.env) {
    const cfg = config ?? {};
    if (cfg.connections !== undefined && !Array.isArray(cfg.connections)) {
        throw new Error('connections должен быть массивом конфигураций подключений.');
    }
    const rawConnections = cfg.connections ?? [];
    const connections = [];
    const seen = new Set();
    for (const raw of rawConnections) {
        if (typeof raw !== 'object' || raw === null)
            continue;
        const name = typeof raw.name === 'string' ? raw.name.trim() : '';
        if (name === '')
            throw new Error('Для каждого подключения в connections требуется поле name.');
        if (seen.has(name.toLowerCase()))
            throw new Error('Имя подключения повторяется: ' + name + '.');
        seen.add(name.toLowerCase());
        const engine = raw.engine;
        if (!ENGINES.includes(engine))
            throw new Error('Подключение ' + name + ' — движок должен быть одним из: sqlite / mysql / postgres.');
        if (raw.readOnly !== undefined && typeof raw.readOnly !== 'boolean') {
            throw new Error('Подключение ' + name + ' — readOnly должен быть логическим значением.');
        }
        if (raw.url !== undefined && typeof raw.url !== 'string') {
            throw new Error('Подключение ' + name + ' — url должен быть строкой.');
        }
        const parsedUrl = typeof raw.url === 'string' && raw.url.trim() !== ''
            ? parseConnectionUrl(raw.url, engine, name)
            : undefined;
        const explicitSsl = raw.ssl !== undefined ? normalizeSslOption(raw.ssl, name) : undefined;
        const resolvedSsl = explicitSsl !== undefined ? explicitSsl : parsedUrl?.ssl;
        const connection = { name, engine: engine };
        if (connection.engine === 'sqlite') {
            const explicitFile = typeof raw.file === 'string' && raw.file.trim() !== '' ? raw.file.trim() : undefined;
            connection.file = explicitFile ?? parsedUrl?.file ?? ':memory:';
        }
        else {
            const explicitHost = typeof raw.host === 'string' && raw.host.trim() !== '' ? raw.host.trim() : undefined;
            const explicitPort = typeof raw.port === 'number' && Number.isInteger(raw.port) && raw.port > 0 && raw.port <= 65535 ? raw.port : undefined;
            const explicitUser = typeof raw.user === 'string' && raw.user.trim() !== '' ? raw.user.trim() : undefined;
            const explicitDatabase = typeof raw.database === 'string' && raw.database.trim() !== '' ? raw.database.trim() : undefined;
            const directPassword = typeof raw.password === 'string' ? raw.password.trim() : '';
            connection.host = explicitHost ?? parsedUrl?.host ?? 'localhost';
            connection.port = explicitPort ?? parsedUrl?.port ?? (connection.engine === 'postgres' ? 5432 : 3306);
            connection.user = explicitUser ?? parsedUrl?.user ?? '';
            connection.database = explicitDatabase ?? parsedUrl?.database ?? '';
            connection.password = directPassword !== ''
                ? directPassword
                : (parsedUrl?.password !== undefined && parsedUrl.password !== ''
                    ? parsedUrl.password
                    : (env[passwordEnvName(name)]?.trim() ?? ''));
            if (connection.database === '')
                throw new Error('Подключение ' + name + ' — отсутствует поле database.');
        }
        if (raw.readOnly === true)
            connection.readOnly = true;
        if (resolvedSsl !== undefined)
            connection.ssl = resolvedSsl;
        connections.push(connection);
    }
    let implicitMemoryDefault = false;
    if (connections.length === 0) {
        connections.push({ name: 'default', engine: 'sqlite', file: ':memory:' });
        implicitMemoryDefault = true;
    }
    let maxRows = 1000;
    if (cfg.maxRows !== undefined) {
        if (typeof cfg.maxRows !== 'number' || !Number.isInteger(cfg.maxRows) || cfg.maxRows <= 0)
            throw new Error('maxRows должен быть целым числом больше 0.');
        maxRows = Math.min(10000, cfg.maxRows);
    }
    let queryTimeoutMs = 60000;
    if (cfg.queryTimeoutMs !== undefined) {
        if (typeof cfg.queryTimeoutMs !== 'number' || !Number.isFinite(cfg.queryTimeoutMs) || cfg.queryTimeoutMs <= 0)
            throw new Error('queryTimeoutMs должен быть числом больше 0 (миллисекунды).');
        queryTimeoutMs = Math.min(600000, Math.max(5000, Math.round(cfg.queryTimeoutMs)));
    }
    let execTimeoutMs = 120000;
    if (cfg.execTimeoutMs !== undefined) {
        if (typeof cfg.execTimeoutMs !== 'number' || !Number.isFinite(cfg.execTimeoutMs) || cfg.execTimeoutMs <= 0)
            throw new Error('execTimeoutMs должен быть числом больше 0 (миллисекунды).');
        execTimeoutMs = Math.min(600000, Math.max(5000, Math.round(cfg.execTimeoutMs)));
    }
    const readOnly = cfg.readOnly === true;
    const writeApproval = cfg.writeApproval !== false;
    const redactColumns = resolveRedactColumns(cfg.redactColumns);
    return { connections, maxRows, readOnly, writeApproval, queryTimeoutMs, execTimeoutMs, redactColumns, implicitMemoryDefault };
}
/** 校验表名/标识符，防注入到 schema 语句。 */
export function assertIdentifier(name, label) {
    const trimmed = name.trim();
    if (!/^[A-Za-z0-9_$]+$/.test(trimmed)) {
        throw new Error(label + ' недопустимо (разрешены только буквы/цифры/подчёркивание/знак доллара): ' + name);
    }
    return trimmed;
}
/**
 * 解析并校验表引用（支持 `table`、`schema.table`、连字符、Unicode、双引号与反引号标识符）。
 * 拒绝空串、NUL/控制字符、未加引号的分号或注释标记、空段与超过两段的点分路径。
 */
export function parseTableRef(input, label = 'Имя таблицы') {
    if (typeof input !== 'string') {
        throw new Error(label + ' недопустимо: должно быть непустой строкой.');
    }
    if (/[\x00-\x1f\x7f]/.test(input)) {
        throw new Error(label + ' недопустимо (не может содержать NUL или управляющие символы).');
    }
    const trimmed = input.trim();
    if (trimmed === '') {
        throw new Error(label + ' не может быть пустым.');
    }
    const segments = [];
    let i = 0;
    while (i <= trimmed.length) {
        if (i === trimmed.length) {
            throw new Error(label + ' недопустимо (есть пустой сегмент схемы или имени таблицы): ' + input);
        }
        const ch = trimmed[i];
        if (ch === '"' || ch === '`') {
            const quote = ch;
            i += 1;
            let value = '';
            let closed = false;
            while (i < trimmed.length) {
                if (trimmed[i] === quote) {
                    if (trimmed[i + 1] === quote) {
                        value += quote;
                        i += 2;
                        continue;
                    }
                    closed = true;
                    i += 1;
                    break;
                }
                value += trimmed[i];
                i += 1;
            }
            if (!closed) {
                throw new Error(label + ' недопустимо (кавычка не закрыта): ' + input);
            }
            if (value === '' || value.trim() === '') {
                throw new Error(label + ' недопустимо (идентификатор в кавычках не может быть пустым): ' + input);
            }
            segments.push(value);
            if (i === trimmed.length)
                break;
            if (trimmed[i] !== '.') {
                throw new Error(label + ' недопустимо (после кавычки допускается только точка или конец строки): ' + input);
            }
            i += 1;
        }
        else {
            const start = i;
            while (i < trimmed.length && trimmed[i] !== '.') {
                const c = trimmed[i];
                if (c === ';' || c === '"' || c === '`' || c === "'" || c === '\\' || c === '(' || c === ')' || c === ',' || /\s/.test(c)) {
                    throw new Error(label + ' недопустимо (содержит недопустимые символы вне кавычек): ' + input);
                }
                i += 1;
            }
            const value = trimmed.slice(start, i);
            if (value === '') {
                throw new Error(label + ' недопустимо (есть пустой сегмент схемы или имени таблицы): ' + input);
            }
            if (value.includes('--') || value.includes('/*') || value.includes('*/')) {
                throw new Error(label + ' недопустимо (не может содержать маркеры комментариев SQL): ' + input);
            }
            segments.push(value);
            if (i === trimmed.length)
                break;
            i += 1;
        }
        if (segments.length >= 2) {
            throw new Error(label + ' недопустимо (поддерживается не более двух сегментов schema.table): ' + input);
        }
    }
    if (segments.length === 2) {
        return { schema: segments[0], table: segments[1] };
    }
    return { table: segments[0] };
}
