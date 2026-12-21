<div align="center">

# CodeCollab

### Платформа для совместного написания кода

Несколько человек правят одни и те же файлы в реальном времени, запускают проект в общем терминале, обсуждают строки кода и принимают изменения через ревью диффа.<br>
Код выполняется в изолированном контейнере без сети, результат выгружается архивом или коммитом на GitHub.

<br>

![Next.js](https://img.shields.io/badge/Next.js_16-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React_19-20232a?style=for-the-badge&logo=react&logoColor=61dafb)
![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?style=for-the-badge&logo=typescript&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=for-the-badge&logo=fastapi&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL_16-336791?style=for-the-badge&logo=postgresql&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Socket.IO_+_Yjs-010101?style=for-the-badge&logo=socketdotio&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-dc382d?style=for-the-badge&logo=redis&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ed?style=for-the-badge&logo=docker&logoColor=white)

[![CI](https://github.com/wxrmz/Codecollab/actions/workflows/ci.yml/badge.svg)](https://github.com/wxrmz/Codecollab/actions/workflows/ci.yml)

**[О проекте](#о-проекте) · [Скриншоты](#как-выглядит) · [Как устроено](#как-устроено) · [Что внутри](#что-внутри) · [Лицензия](#лицензия)**

<br>

<img src="docs/media/live-collab.gif" alt="Два человека в одном проекте: bob печатает справа, у alice слева строка появляется сразу, оба вводят команды в один терминал" width="100%">

</div>

<br>

## О проекте

CodeCollab — веб-редактор для команды, которой нужно писать код вместе, а не пересылать файлы.

<table>
  <tr>
    <td width="50%" valign="middle">
      <b>Редактирование вместе</b><br>Каждый файл — общий документ: правки и курсоры видны сразу у всех. Режим слежения: редактор открывает файл коллеги и прокручивается вслед за ним, Esc — выйти.
    </td>
    <td width="50%" valign="middle">
      <b>Общий терминал</b><br>Проект запускается целиком, импорты между файлами работают. Вывод видят все участники, а редакторы могут вводить данные в запущенную программу. Python, JavaScript, TypeScript, Java, C, C++ и Go.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="middle">
      <b>Ревью</b><br>Комментарии к строкам с ответами и готовой правкой, которая применяется в один клик. Предложения изменений сразу на несколько файлов с диффом и кнопкой «Merge».
    </td>
    <td width="50%" valign="middle">
      <b>Команда</b><br>Чат проекта с Markdown и <code>@упоминаниями</code>, центр уведомлений со ссылками на нужную строку, лента активности. Четыре роли в проекте: владелец, редактор, ревьюер, наблюдатель.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="middle">
      <b>Организации</b><br>Общее пространство команды: проекты внутри организации открыты всем её участникам. Роли владелец › администратор › модератор › участник, передача владения, мьют и бан, журнал всех действий.
    </td>
    <td width="50%" valign="middle">
      <b>Чат организации</b><br>Ответы на сообщения, редактирование и удаление, реакции, <code>@упоминания</code> с уведомлением, индикатор «печатает» и подгрузка истории. Модератор удаляет только сообщения тех, кто ниже его по роли.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="middle">
      <b>Профиль</b><br>Аватар, о себе, статистика (проекты, принятые изменения, ревью, комментарии, сообщения) и карта активности за год, нарисованная ASCII-символами.
    </td>
    <td width="50%" valign="middle">
      <b>Список проектов</b><br>Закрепление наверху, порядок перетаскиванием, фильтр «Все · Личные · организация».
    </td>
  </tr>
  <tr>
    <td width="50%" valign="middle">
      <b>Старт</b><br>Новый проект пустым или из готового шаблона на шести языках, загрузка файлов и <code>.zip</code>, импорт публичного репозитория с GitHub.
    </td>
    <td width="50%" valign="middle">
      <b>Публикация</b><br>Скачать проект архивом, отправить коммитом в ветку на GitHub или открыть по ссылке только для чтения без аккаунта.
    </td>
  </tr>
</table>

<br>

## Как выглядит

### Компьютер

<table>
  <tr>
    <td width="50%" align="center"><img src="docs/media/editor.png" alt="Редактор с курсором коллеги, комментарием с правкой и общим терминалом"><br><b>Редактор</b><br><sub>курсор коллеги, комментарий с правкой, общий терминал</sub></td>
    <td width="50%" align="center"><img src="docs/media/change-review.png" alt="Предложение изменений: два файла, дифф, кнопка Merge"><br><b>Предложение изменений</b><br><sub>дифф по файлам и принятие в один клик</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/media/chat.png" alt="Чат проекта с упоминаниями"><br><b>Чат</b><br><sub>Markdown, упоминания с уведомлением</sub></td>
    <td align="center"><img src="docs/media/activity.png" alt="Лента активности проекта"><br><b>Активность</b><br><sub>всё, что происходило в проекте</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/media/dashboard.png" alt="Список проектов: свои и общие"><br><b>Проекты</b><br><sub>свои и общие, роль и кто сейчас онлайн</sub></td>
    <td align="center"><img src="docs/media/share-link.png" alt="Публичная страница проекта только для чтения"><br><b>Ссылка для чтения</b><br><sub>проект открывается без аккаунта</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/media/org-chat.png" alt="Чат организации: ответы, реакции, упоминания"><br><b>Чат организации</b><br><sub>ответы, реакции, упоминания</sub></td>
    <td align="center"><img src="docs/media/org-members.png" alt="Участники организации с ролями"><br><b>Участники и роли</b><br><sub>администратор, модератор, участник</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/media/profile.png" alt="Профиль: статистика и карта активности"><br><b>Профиль</b><br><sub>статистика и карта активности за год</sub></td>
    <td align="center"><img src="docs/media/landing.png" alt="Главная страница"><br><b>Главная</b></td>
  </tr>
</table>

### Телефон

<div align="center">
<table>
  <tr>
    <td align="center"><img src="docs/media/mobile-landing.png" alt="Мобильная версия: главная" width="180"><br><sub><b>Главная</b></sub></td>
    <td align="center"><img src="docs/media/mobile-dashboard.png" alt="Мобильная версия: проекты" width="180"><br><sub><b>Проекты</b></sub></td>
    <td align="center"><img src="docs/media/mobile-editor.png" alt="Мобильная версия: редактор" width="180"><br><sub><b>Редактор</b></sub></td>
    <td align="center"><img src="docs/media/mobile-chat.png" alt="Мобильная версия: чат" width="180"><br><sub><b>Чат</b></sub></td>
    <td align="center"><img src="docs/media/mobile-share.png" alt="Мобильная версия: ссылка для чтения" width="180"><br><sub><b>Ссылка для чтения</b></sub></td>
  </tr>
</table>
</div>

<br>

## Как устроено

```mermaid
flowchart LR
    U["Браузер<br/>Next.js · Monaco · xterm.js"]

    subgraph app["Docker Compose (порты только на 127.0.0.1)"]
        F["frontend<br/>Next.js 16 standalone"]
        B["backend<br/>FastAPI · один воркер"]
        DB[("PostgreSQL 16")]
        RD[("Redis<br/>счётчики лимитов")]
        R["runner<br/>без сети · tmpfs · pty"]
    end

    GH["GitHub API"]

    U -- "страницы · CSP с nonce на каждый запрос" --> F
    U -- "REST /api · httpOnly-cookie + проверка Origin" --> B
    U -- "Socket.IO: присутствие, слежение, чат,<br/>комментарии, уведомления, терминал" --> B
    U -- "Yjs websocket /yjs: синхронизация текста" --> B
    B -- "SQLAlchemy · Alembic" --> DB
    B -- "лимиты частоты" --> RD
    B -- "токен, только внутренняя сеть" --> R
    B -- "коммит токеном пользователя<br/>(используется один раз, не хранится)" --> GH
```

<br>

## Что внутри

<table>
  <tr>
    <td width="50%" valign="middle">
      <b>Синхронизация</b><br>Текст файла — CRDT-документ Yjs: одновременные правки сливаются без конфликтов и без центральной очереди операций. Бэкенд держит живой документ и сохраняет его в Postgres, поэтому опоздавший участник и обычный REST-запрос видят один и тот же текст.
    </td>
    <td width="50%" valign="middle">
      <b>Песочница</b><br>Код никогда не выполняется в бэкенде. Файлы проекта уходят в отдельный контейнер <code>runner</code>: без сети, файловая система только для чтения, без root и capabilities, лимиты памяти, CPU, процессов, времени и объёма вывода. Терминал — настоящий pty.
    </td>
  </tr>
  <tr>
    <td valign="middle">
      <b>Безопасность</b><br>Сессия в httpOnly-cookie, проверка Origin у каждого изменяющего запроса и websocket. Выход отзывает все токены и сразу закрывает открытые сокеты. Строгий CSP: выполняются только скрипты с nonce текущего запроса. Лимиты частоты входа, регистрации, запусков и чатов хранятся в Redis. Роль проверяется на сервере в каждом маршруте и событии сокета; чужой проект отвечает 404. Токен GitHub не сохраняется и не пишется в логи.
    </td>
    <td valign="middle">
      <b>Реальное время</b><br>Socket.IO несёт присутствие, слежение за коллегой, чаты, комментарии, уведомления и поток терминала. Запросы к базе идут в пуле потоков, поэтому не тормозят сокеты и синхронизацию текста. Уведомления хранятся на сервере, со счётчиком непрочитанных и ссылками прямо на строку, изменение или сообщение.
    </td>
  </tr>
  <tr>
    <td valign="middle">
      <b>Ревью кода</b><br>Статический анализ: ruff для Python, ESLint для JavaScript (запускается в песочнице), собственные проверки для Java. Замечания подчёркиваются в редакторе и обновляются после сохранения. Снимки версий с диффом и откатом.
    </td>
    <td valign="middle">
      <b>Проверки</b><br>60 тестов pytest: API, роли проекта и организации, чат, лимиты, синхронизация Yjs, закрытие сокетов при выходе. Миграции Alembic. CI на GitHub Actions прогоняет тесты, собирает песочницу и фронтенд, проверяет типы и зависимости.
    </td>
  </tr>
</table>

**Стек:** Next.js 16 · React 19 · TypeScript · Tailwind CSS · Motion · Monaco Editor · xterm.js · Yjs · Socket.IO · FastAPI · SQLAlchemy 2 · Alembic · PostgreSQL 16 · Redis · Docker Compose

<br>

## Структура

```
backend/
├── app/
│   ├── main.py         приложение FastAPI, маршрутизация websocket в Yjs или Socket.IO
│   ├── collab.py       комнаты Yjs: доступ, режим только для чтения, загрузка и сохранение текста
│   ├── realtime.py     Socket.IO: присутствие, слежение, ввод в терминал, рассылки
│   ├── terminal.py     сессии общего терминала и связь с песочницей
│   ├── access.py       проверка ролей, лимиты частоты (Redis или память процесса)
│   ├── routers/        API: auth, users, projects, files, comments, analysis, run, chat, changes, sharing,
│   │                   notifications, orgs, org_chat
│   ├── analysis/       ruff, ESLint через песочницу, проверки Java
│   └── seed_demo.py    демо-пользователи и проекты через API
├── alembic/            миграции
└── tests/              pytest: API, роли, организации, чат, Yjs
runner/                 песочница для запуска кода
frontend/src/
├── app/                главная и проекты, вход, регистрация, профиль, организация, проект, публичная страница s/[token]
├── components/         редактор, дерево файлов, терминал, комментарии, чаты, участники, изменения, ревью, снимки
├── lib/                API-клиент, связка Yjs ↔ Monaco, Monaco со своего сервера, тема редактора
├── proxy.ts            CSP с nonce на каждый запрос
└── hooks/              подключение к сокету проекта
docs/                   руководство разработчика, скриншоты и GIF
docker-compose.yml      db, redis, backend, runner, frontend
```

Настройка, запуск, демо-данные, все возможности по пунктам и полный список API — в [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

<br>

## Лицензия

Код — под лицензией [MIT](LICENSE).
