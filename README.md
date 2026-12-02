# @sharap0vka/dsh-sql-ru

Русифицированная сборка плагина [dsh-sql](https://github.com/STARDUSTLC666/dsh-sql) **v0.9.4** для DeepSeek Harness.

Оригинал: STARDUSTLC666, лицензия MIT. Переведены бандлы `lib/*.js`, карточка `locale/ru.json` и `docs/USAGE.ru.md`.

## Установка

Если уже стоит `dsh-sql`, удалите его. Этот пакет монтируется отдельной строкой `sharap0vka-sql-ru`.

### Интерфейс

Плагины → Добавить плагин. В первое поле достаточно ссылки, реестр оставьте официальным:

```text
https://github.com/sharap0vka/dsh-sql-ru
```

Поле «Пользовательский адрес» не заполняйте: это адрес npm-реестра, не GitHub.

### Терминал

Нужен `dsh` из DeepSeek Harness.

```bash
dsh plugin --profile desktop add github:sharap0vka/dsh-sql-ru
```

После установки полностью перезапустите DeepSeek Harness.

## Обновления оригинала

Словари и скрипты перевода лежат в [`i18n/`](./i18n/). Они не нужны для установки.

## Лицензия

MIT — как у оригинального плагина (см. `LICENSE`).
