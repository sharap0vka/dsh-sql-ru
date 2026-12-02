export function approvalPolicy(ctx, execution) {
    try {
        const service = (ctx.get ? ctx.get('approval') : ctx.approval);
        const session = execution?.agent?.session;
        const policy = (session === undefined ? undefined : (service?.effectivePolicy?.(session) ?? service?.overrideOf?.(session))) ?? service?.config?.policy;
        return policy === 'ask' || policy === 'never' ? policy : 'unknown';
    }
    catch {
        return 'unknown';
    }
}
export function approvalProblem(policy, setting) {
    if (policy === 'ask')
        return undefined;
    if (policy === 'never')
        return 'Плагин требует подтверждения, но текущая политика подтверждения сессии never не позволяет запрашивать; операция не выполнена. Переключитесь в режим с возможностью запроса или явно установите ' + setting + '=false (подтверждение требуется, но эта сессия не может его запросить; действие не выполнено).';
    return 'Не удалось прочитать политику подтверждения хоста, операция не выполнена. Проверьте службу подтверждения DSH или конфигурацию плагина.';
}
