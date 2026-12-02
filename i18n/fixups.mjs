// Hand-written corrections that literal-by-literal replacement cannot express:
// number agreement in composed lines and one leftover English fragment.
export const FIXUPS = {
  tools: [
    // "Всего 3 подключений…" -> "Подключений к базе данных: 3."
    [
      "'Всего ' + connections.length + ' подключений к базе данных: '",
      "'Подключений к базе данных: ' + connections.length + '. '",
    ],
    // "Всего 2 таблиц: a, b" -> "Таблиц: 2 — a, b"
    [
      "'Всего ' + tables.length + ' таблиц: ' + tables.join(', ')",
      "'Таблиц: ' + tables.length + ' — ' + tables.join(', ')",
    ],
    // "Запрос вернул 3 строк (формат table)" -> "Запрос вернул строк: 3 (формат table)"
    ["'Запрос вернул ' + rec.rowCount + ' строк (формат '", "'Запрос вернул строк: ' + rec.rowCount + ' (формат '"],
    // "Запрос вернул 3 строк" (plain header)
    ["const header = 'Запрос вернул ' + rec.rowCount + ' строк'", "const header = 'Запрос вернул строк: ' + rec.rowCount"],
    // "Не найдено подключение с именем X к базе данных…" -> "Подключение с именем X к базе данных не найдено…"
    ["'Не найдено подключение с именем '", "'Подключение с именем '"],
    [
      "' к базе данных. Посмотреть список существующих подключений можно через sql_list, или добавьте это подключение в DSH «Настройки → Плагины → Базы данных (dsh-sql)» / cordis.patch.yml.'",
      "' к базе данных не найдено. Посмотреть список существующих подключений можно через sql_list или добавьте это подключение в DSH «Настройки → Плагины → Базы данных (dsh-sql)» / cordis.patch.yml.'",
    ],
    // "Выполнено (conn): затронуто 3 строк" -> "…затронуто строк: 3"
    ["'): затронуто ' + changes + ' строк'", "'): затронуто строк: ' + changes"],
    // "…: всего 3 таблиц" -> "…: всего таблиц: 3"
    ["'): всего ' + tables.length + ' таблиц'", "'): всего таблиц: ' + tables.length"],
  ],
  approval: [
    // The Chinese string was translated, but this English tail had no CJK and stayed.
    [
      "'=false / Confirmation is required but this session cannot ask; no action was performed.'",
      "'=false (подтверждение требуется, но эта сессия не может его запросить; действие не выполнено).'",
    ],
  ],
  "sql-lexer": [
    // "Всего 2 операторов: " -> "Всего операторов: 2"
    ["'Всего ' + effective.length + ' операторов: '", "'Всего операторов: ' + effective.length"],
  ],
  web: [
    // "Обнаружен дублирующийся заголовок запроса: " is fine; nothing to fix.
  ],
};
