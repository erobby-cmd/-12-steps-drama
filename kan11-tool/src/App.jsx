// TODO: Replace with your App.jsx content
// The backend server is at http://localhost:3001/api/chat
// Send requests as: POST { system, messages }

import { useState } from 'react'

export default function App() {
  const [status, setStatus] = useState('מוכן')

  async function testServer() {
    setStatus('בודק...')
    try {
      const res = await fetch('http://localhost:3001/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          system: 'ענה בעברית בקצרה.',
          messages: [{ role: 'user', content: 'שלום!' }],
        }),
      })
      const data = await res.json()
      setStatus(data.content?.[0]?.text || JSON.stringify(data))
    } catch (err) {
      setStatus('שגיאה: ' + err.message)
    }
  }

  return (
    <div style={{ fontFamily: 'sans-serif', padding: '2rem', direction: 'rtl' }}>
      <h1>כאן 11 — כלי הצעות</h1>
      <p>יש להחליף קובץ זה ב-App.jsx האמיתי שלך.</p>
      <button onClick={testServer}>בדוק חיבור לשרת</button>
      <p>{status}</p>
    </div>
  )
}
