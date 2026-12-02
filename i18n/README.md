# Русификация плагина dsh-sql (v0.9.4)

В отличие от плагинов без локалей, у `dsh-sql` уже есть собственный слой языков (`STRINGS`
в клиенте, i18n-объект в схеме настроек, `locale/*.json`). Поэтому перевод сделан так,
чтобы сохранить zh/en и добавить русский:

| Файл | Что изменено |
|---|---|
| `lib/client.js` | добавлен объект `RU` (118 ключей) рядом с `STRINGS`; `textFor()` отдаёт RU для локали `ru`; `readLocale()` и `language()` распознают `ru`; встроенный блок автообновлений (dsh-updates) переведён на русский (его тексты не имели словаря); в двух регулярных выражениях, которые читают подписи кнопок **штатного** интерфейса DSH, добавлены русские варианты («Сохранение…», «Сохранить») |
| `lib/tools.js` | описания и сообщения шести инструментов (`sql_list`, `sql_query`, `sql_exec`, `sql_schema`, `sql_stats`, `sql_health`) — по-русски |
| `lib/sql-lexer.js` | сообщения защиты от записи и разбор опасных операторов |
| `lib/adapters.js`, `lib/sqlite-adapter.js`, `lib/sqlite-engine.js` | подсказки и ошибки подключения/движка |
| `lib/approval.js` | причины отказа шлюза подтверждения |
| `lib/config.js` | ошибки конфигурации |
| `lib/web.js` | ответы API панели настроек |
| `lib/index.js` | сообщения шлюза записи и карточка подтверждения |
| `lib/host-config.js` | описания полей схемы: базовые `description()` по-русски, zh/en-блоки i18n сохранены, добавлен блок `ru` |
| `locale/ru.json` | карточка плагина: название, описание, ссылка на русскую документацию |
| `docs/USAGE.ru.md` | русская страница плагина (возможности, 3 шага, инструменты, защита, устранение неполадок) |
| `package.json` | описание пакета и ключевые слова |
| `cordis.patch.yml` | комментарии-подсказки по конфигурации |

## Что где лежит

| Путь | Назначение |
|---|---|
| `inv/` | инвентари строк по модулям (`inv-*.json`, `tsv-*.tsv`) и пары `STRINGS` (`strings-pairs.json`) |
| `dict-*.json` | переводы: для хостовых модулей ключ = номер в инвентаре, для клиента — `dict-strings-ru.json` (ключи `STRINGS`) и `dict-client-outside.json` (тексты вне `STRINGS`) |
| `jstok.mjs` | токенайзер (строки, шаблоны с `${}`, комментарии); `rewrite()` умеет ограничивать область замены |
| `build-all.mjs` | пересборка хостовых модулей: `node build-all.mjs backup/lib out` |
| `build-host-config.mjs` | пересборка схемы настроек с блоком `ru` |
| `build-client.mjs` | пересборка клиента: правки локали, объект `RU`, перевод блока автообновлений, регулярные выражения |
| `fixups.mjs` | точечные правки, которые нельзя выразить заменой литерала (согласование числительных, остаток английского текста) |
| `staging/` | `locale/ru.json`, `docs/USAGE.ru.md`, `package.json`, `cordis.patch.yml` |
| `backup/lib/*.js` | исходные файлы плагина до перевода (сюда же `package.json.orig`, `cordis.patch.yml.orig`) |

## Пересборка

```powershell
$node = "C:\Users\ivkruglov\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"
$pkg  = "$env:DSH_PROFILE_DIR\node_modules\dsh-sql"
& $node build-all.mjs backup/lib out
& $node build-host-config.mjs backup/lib/host-config.js out/host-config.js
& $node build-client.mjs backup/lib/client.js out/client.js
# затем скопировать out\*.js в $pkg\lib и staging-файлы на место (нужны права на запись в профиль)
```

## Откат

```powershell
$pkg = "$env:DSH_PROFILE_DIR\node_modules\dsh-sql"
Copy-Item backup\lib\*.js $pkg\lib -Force
Copy-Item backup\package.json.orig $pkg\package.json -Force
Copy-Item backup\cordis.patch.yml.orig $pkg\cordis.patch.yml -Force
Remove-Item $pkg\locale\ru.json, $pkg\docs\USAGE.ru.md -Force
```

## Проверено

- `node --check` для всех изменённых модулей;
- ни одного китайского литерала не осталось вне таблицы `STRINGS`, блока `zh:` в схеме настроек и комментариев кода;
- все 11 модулей импортируются в Node (экспорты на месте);
- смоук-тесты: подсказка ошибки подключения, сводка опасных операторов (`DROP`/`DELETE` без `WHERE`), отказ шлюза подтверждения, схема конфигурации содержит локали `zh,en,ru`, описания инструментов по-русски;
- `locale/ru.json` валиден, объявленный `docs/USAGE.ru.md` существует;
- `STRINGS` (118 ключей) и `RU` (118 ключей) полностью совпадают по составу.

## Ограничения

- Визуальная проверка в браузере недоступна (страница GUI требует токен авторизации, браузерного управления нет): интерфейс нужно проверить после перезапуска DSH.
- Согласование числительных в склейках вида «всего N таблиц» исправлено для основных сообщений (`fixups.mjs`), но в редких составных строках формы могут остаться стилистически неточными.
- Правка сделана в установленных файлах: обновление плагина перезапишет перевод — повторите пересборку и установку.
