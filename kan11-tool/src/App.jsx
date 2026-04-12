import { useState, useRef } from 'react'

const STORAGE_KEY = 'kan11_api_key'
const API_URL = 'https://api.anthropic.com/v1/messages'

const SYSTEM_PROMPT = `אתה עוזר מקצועי לכתיבת הצעות תוכן לכאן 11, ערוץ הטלוויזיה הציבורי הישראלי.
תפקידך לסייע ביצירת הצעות תוכן מקצועיות, משכנעות ומעניינות בעברית.
הצעות טובות לכאן 11 כוללות: חזון ברור, קהל יעד מוגדר, ערך ציבורי, ייחודיות, וביצועיות.
כתוב תמיד בעברית, בסגנון מקצועי ומשכנע.`

export default function App() {
  const [apiKey, setApiKey] = useState(() => localStorage.getItem(STORAGE_KEY) || '')
  const [showApiKey, setShowApiKey] = useState(!localStorage.getItem(STORAGE_KEY))
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState('')
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [freeQ, setFreeQ] = useState('')
  const [docText, setDocText] = useState('')
  const [docName, setDocName] = useState('')
  const fileInputRef = useRef()

  const [form, setForm] = useState({
    name: '',
    genre: '',
    audience: '',
    description: '',
    episodes: '',
    duration: '',
    team: '',
    extra: '',
  })

  function saveApiKey() {
    localStorage.setItem(STORAGE_KEY, apiKey.trim())
    setShowApiKey(false)
  }

  function updateForm(field, value) {
    setForm(prev => ({ ...prev, [field]: value }))
  }

  async function loadWord(e) {
    const file = e.target.files[0]
    if (!file) return
    try {
      const mammoth = await import('mammoth')
      const arrayBuffer = await file.arrayBuffer()
      const { value } = await mammoth.extractRawText({ arrayBuffer })
      setDocText(value)
      setDocName(file.name)
    } catch (err) {
      setError('שגיאה בקריאת המסמך: ' + err.message)
    }
  }

  async function callClaude(userMessage) {
    const key = localStorage.getItem(STORAGE_KEY) || apiKey.trim()
    if (!key) {
      setError('נא להזין מפתח API תחילה')
      setShowApiKey(true)
      return
    }
    setLoading(true)
    setError('')
    setResult('')
    try {
      const res = await fetch(API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': key,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify({
          model: 'claude-sonnet-4-6',
          max_tokens: 4096,
          system: SYSTEM_PROMPT,
          messages: [{ role: 'user', content: userMessage }],
        }),
      })
      const data = await res.json()
      if (data.error) throw new Error(data.error.message)
      setResult(data.content?.[0]?.text || '')
    } catch (err) {
      setError('שגיאה: ' + err.message)
    } finally {
      setLoading(false)
    }
  }

  function buildFormSummary() {
    const lines = []
    if (form.name) lines.push(`שם התוכנית: ${form.name}`)
    if (form.genre) lines.push(`ז'אנר: ${form.genre}`)
    if (form.audience) lines.push(`קהל יעד: ${form.audience}`)
    if (form.episodes) lines.push(`מספר פרקים: ${form.episodes}`)
    if (form.duration) lines.push(`אורך פרק: ${form.duration} דקות`)
    if (form.team) lines.push(`צוות יצירה: ${form.team}`)
    if (form.description) lines.push(`\nתיאור הפרויקט:\n${form.description}`)
    if (form.extra) lines.push(`\nמידע נוסף:\n${form.extra}`)
    if (docText) lines.push(`\nתוכן מסמך מצורף (${docName}):\n${docText}`)
    return lines.join('\n')
  }

  async function generateProposal() {
    const summary = buildFormSummary()
    if (!summary.trim()) { setError('נא למלא לפחות כמה פרטים על התוכנית'); return }
    await callClaude(`בהתבסס על הפרטים הבאים, כתוב הצעת תוכן מקצועית ומלאה לכאן 11. כלול: כותרת, תקציר מנהלים, תיאור מפורט, ייחוד התוכנית, קהל יעד, מבנה הפרקים, וצוות היצירה.\n\n${summary}`)
  }

  async function improveText() {
    const summary = buildFormSummary()
    if (!summary.trim()) { setError('נא למלא לפחות כמה פרטים על התוכנית'); return }
    await callClaude(`שפר ועצב מחדש את הצעת התוכן הבאה לכאן 11. שמור על המהות אך הפוך אותה למשכנעת ומקצועית יותר:\n\n${summary}`)
  }

  async function askFree() {
    if (!freeQ.trim()) return
    const summary = buildFormSummary()
    const context = summary.trim() ? `הקשר ההצעה:\n${summary}\n\n` : ''
    await callClaude(`${context}שאלה: ${freeQ}`)
    setFreeQ('')
  }

  async function copyResult() {
    await navigator.clipboard.writeText(result)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const s = styles
  return (
    <div style={s.page}>
      <header style={s.header}>
        <div>
          <h1 style={s.title}>כאן 11</h1>
          <div style={s.subtitle}>כלי כתיבת הצעות תוכן</div>
        </div>
        <button style={s.keyBtn} onClick={() => setShowApiKey(v => !v)}>
          ⚙ {showApiKey ? 'סגור' : 'הגדרות'}
        </button>
      </header>

      {showApiKey && (
        <div style={s.card}>
          <label style={s.label}>מפתח Anthropic API</label>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              style={{ ...s.input, flex: 1, direction: 'ltr', letterSpacing: 1 }}
              type="password"
              placeholder="sk-ant-..."
              value={apiKey}
              onChange={e => setApiKey(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && saveApiKey()}
            />
            <button style={s.btn} onClick={saveApiKey}>שמור</button>
          </div>
          <small style={{ color: '#777', marginTop: 4, display: 'block' }}>
            המפתח נשמר רק בדפדפן שלך — לא נשלח לשום שרת.
          </small>
        </div>
      )}

      <div style={s.card}>
        <h2 style={s.sectionTitle}>פרטי ההצעה</h2>

        <div style={s.row}>
          <Field label="שם התוכנית *" value={form.name} onChange={v => updateForm('name', v)} placeholder="למשל: הדרך הביתה" />
          <Field label="ז'אנר" value={form.genre} onChange={v => updateForm('genre', v)} placeholder="דרמה / דוקו / קומדיה / ילדים..." />
        </div>

        <div style={s.row}>
          <Field label="קהל יעד" value={form.audience} onChange={v => updateForm('audience', v)} placeholder="למשל: 25-45, כלל המשפחה" />
          <Field label="צוות יצירה" value={form.team} onChange={v => updateForm('team', v)} placeholder="שם הבמאי/ת, המפיק/ה..." />
        </div>

        <div style={s.row}>
          <Field label="מספר פרקים" value={form.episodes} onChange={v => updateForm('episodes', v)} placeholder="למשל: 8" />
          <Field label="אורך פרק (דקות)" value={form.duration} onChange={v => updateForm('duration', v)} placeholder="למשל: 45" />
        </div>

        <TextArea
          label="תיאור הפרויקט"
          value={form.description}
          onChange={v => updateForm('description', v)}
          placeholder="תאר את הרעיון, העלילה, הדמויות הראשיות, הקונפליקט המרכזי..."
          rows={6}
        />

        <TextArea
          label="מידע נוסף / ייחוד התוכנית"
          value={form.extra}
          onChange={v => updateForm('extra', v)}
          placeholder="מה מייחד את הפרויקט? למה כאן 11? הפקות קודמות..."
          rows={3}
        />

        <div style={s.fileRow}>
          <input ref={fileInputRef} type="file" accept=".docx" style={{ display: 'none' }} onChange={loadWord} />
          <button style={s.secondaryBtn} onClick={() => fileInputRef.current.click()}>
            📄 העלה מסמך Word
          </button>
          {docName && (
            <span style={{ color: '#2e7d32', fontSize: 14 }}>
              ✓ {docName} ({docText.length} תווים)
            </span>
          )}
        </div>
      </div>

      <div style={s.card}>
        <h2 style={s.sectionTitle}>פעולות AI</h2>
        <div style={s.actionRow}>
          <button style={s.btn} onClick={generateProposal} disabled={loading}>
            ✍ כתוב הצעה מסודרת
          </button>
          <button style={s.secondaryBtn} onClick={improveText} disabled={loading}>
            ✨ שפר טקסט קיים
          </button>
        </div>

        <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
          <input
            style={{ ...s.input, flex: 1 }}
            placeholder="שאל שאלה חופשית על ההצעה..."
            value={freeQ}
            onChange={e => setFreeQ(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && askFree()}
          />
          <button style={s.btn} onClick={askFree} disabled={loading || !freeQ.trim()}>שאל</button>
        </div>
      </div>

      {loading && (
        <div style={s.loading}>
          <div style={s.spinner} />
          Claude כותב...
        </div>
      )}

      {error && <div style={s.errorBox}>{error}</div>}

      {result && (
        <div style={s.card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <h2 style={{ ...s.sectionTitle, margin: 0 }}>תוצאה</h2>
            <button style={s.secondaryBtn} onClick={copyResult}>
              {copied ? '✓ הועתק!' : '📋 העתק'}
            </button>
          </div>
          <pre style={s.result}>{result}</pre>
        </div>
      )}

      <footer style={s.footer}>
        כלי זה משתמש ב-Claude API של Anthropic · המפתח נשמר רק בדפדפן שלך
      </footer>
    </div>
  )
}

function Field({ label, value, onChange, placeholder = '' }) {
  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      <label style={styles.label}>{label}</label>
      <input
        style={styles.input}
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
      />
    </div>
  )
}

function TextArea({ label, value, onChange, placeholder = '', rows = 4 }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <label style={styles.label}>{label}</label>
      <textarea
        style={{ ...styles.input, height: 'auto', resize: 'vertical' }}
        rows={rows}
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
      />
    </div>
  )
}

const styles = {
  page: {
    maxWidth: 820,
    margin: '0 auto',
    padding: '16px',
    fontFamily: '"Segoe UI", Arial, sans-serif',
    direction: 'rtl',
    backgroundColor: '#f0f2f5',
    minHeight: '100vh',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
    padding: '16px 20px',
    background: '#1a237e',
    borderRadius: 10,
    color: '#fff',
  },
  title: { margin: 0, fontSize: 26, fontWeight: 'bold', color: '#fff' },
  subtitle: { fontSize: 14, color: '#c5cae9', marginTop: 2 },
  card: {
    background: '#fff',
    borderRadius: 10,
    padding: '20px 24px',
    marginBottom: 16,
    boxShadow: '0 1px 4px rgba(0,0,0,0.08)',
  },
  sectionTitle: { margin: '0 0 16px', color: '#1a237e', fontSize: 17, fontWeight: 'bold' },
  label: { display: 'block', marginBottom: 5, fontWeight: '600', fontSize: 14, color: '#444' },
  input: {
    width: '100%',
    padding: '9px 12px',
    border: '1px solid #dde1e7',
    borderRadius: 7,
    fontSize: 15,
    boxSizing: 'border-box',
    direction: 'rtl',
    background: '#fafbfc',
    outline: 'none',
    transition: 'border-color 0.2s',
  },
  row: { display: 'flex', gap: 14, marginBottom: 14 },
  btn: {
    padding: '10px 22px',
    background: '#1a237e',
    color: '#fff',
    border: 'none',
    borderRadius: 7,
    cursor: 'pointer',
    fontSize: 15,
    fontWeight: 'bold',
    whiteSpace: 'nowrap',
  },
  secondaryBtn: {
    padding: '9px 16px',
    background: '#e8eaf6',
    color: '#1a237e',
    border: '1px solid #9fa8da',
    borderRadius: 7,
    cursor: 'pointer',
    fontSize: 14,
    whiteSpace: 'nowrap',
  },
  keyBtn: {
    padding: '7px 14px',
    background: 'rgba(255,255,255,0.15)',
    color: '#fff',
    border: '1px solid rgba(255,255,255,0.4)',
    borderRadius: 7,
    cursor: 'pointer',
    fontSize: 14,
  },
  actionRow: { display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 4 },
  fileRow: { display: 'flex', alignItems: 'center', gap: 12, marginTop: 8 },
  loading: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    padding: 20,
    color: '#1a237e',
    fontSize: 16,
    background: '#fff',
    borderRadius: 10,
    marginBottom: 16,
    boxShadow: '0 1px 4px rgba(0,0,0,0.08)',
  },
  spinner: {
    width: 20,
    height: 20,
    border: '3px solid #e8eaf6',
    borderTop: '3px solid #1a237e',
    borderRadius: '50%',
    animation: 'spin 0.8s linear infinite',
  },
  errorBox: {
    background: '#ffebee',
    color: '#c62828',
    padding: '12px 16px',
    borderRadius: 8,
    marginBottom: 16,
    fontSize: 14,
  },
  result: {
    whiteSpace: 'pre-wrap',
    fontSize: 15,
    lineHeight: 1.8,
    color: '#222',
    margin: 0,
    direction: 'rtl',
    textAlign: 'right',
    fontFamily: '"Segoe UI", Arial, sans-serif',
  },
  footer: {
    textAlign: 'center',
    color: '#aaa',
    fontSize: 12,
    padding: '8px 0 16px',
  },
}
