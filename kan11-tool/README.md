# כאן 11 — כלי כתיבת הצעות

כלי לכתיבת הצעות תוכן לכאן 11, מבוסס על React + Vite עם backend מאובטח ל-Anthropic API.

---

## דרישות מקדימות

- [Node.js](https://nodejs.org/) גרסה 18 ומעלה
- מפתח API של Anthropic

---

## התקנה

### 1. התקנת תלויות ה-Frontend

```bash
cd kan11-tool
npm install
```

### 2. התקנת תלויות ה-Backend

```bash
cd kan11-tool/server
npm install
```

---

## הגדרת מפתח ה-API

1. פתחו את הקובץ `server/.env`
2. החליפו את `your_key_here` במפתח ה-API שלכם מ-[Anthropic Console](https://console.anthropic.com):

```
ANTHROPIC_API_KEY=sk-ant-...
```

---

## הרצת הפרויקט

### שלב 1 — הפעלת השרת (Backend)

```bash
cd kan11-tool/server
npm start
```

השרת יעלה על: `http://localhost:3001`

### שלב 2 — הפעלת ה-Frontend

בטרמינל נפרד:

```bash
cd kan11-tool
npm run dev
```

הפרויקט יפתח על: `http://localhost:5173`

---

## מבנה הפרויקט

```
kan11-tool/
├── src/
│   ├── App.jsx       # הממשק הראשי
│   └── main.jsx      # נקודת הכניסה
├── server/
│   ├── index.js      # שרת Express
│   ├── package.json
│   └── .env          # מפתח ה-API (לא עולה ל-git)
├── index.html
├── vite.config.js
└── package.json
```

---

## טכנולוגיות

- **Frontend**: React 18 + Vite
- **Backend**: Node.js + Express + CORS
- **AI**: Anthropic API (claude-sonnet-4-6)
- **קריאת Word**: Mammoth.js (בצד הלקוח)
