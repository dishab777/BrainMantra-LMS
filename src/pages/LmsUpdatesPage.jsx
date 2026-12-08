import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../utils/api'

const dateTime = value => value ? new Date(value).toLocaleString() : 'No date'

export default function LmsUpdatesPage() {
  const [tab, setTab] = useState('announcements')
  const [data, setData] = useState({ announcements: [], notifications: [], calendar: [] })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const load = async () => {
    setLoading(true); setError('')
    try {
      const [announcements, notifications, calendar] = await Promise.all([
        api.get('/lms/student/announcements'), api.get('/lms/student/notifications'), api.get('/lms/student/calendar')
      ])
      setData({ announcements: announcements.data, notifications: notifications.data, calendar: calendar.data })
    } catch (e) { setError(e.response?.data?.message || 'Could not load your LMS updates.') } finally { setLoading(false) }
  }
  useEffect(() => { load() }, [])
  const openAnnouncement = async item => {
    if (!item.read_at) { await api.post(`/lms/student/announcements/${item.id}/read`); setData(v => ({ ...v, announcements: v.announcements.map(a => a.id === item.id ? { ...a, read_at: new Date().toISOString() } : a) })) }
  }
  const readNotification = async item => {
    if (!item.read_at) { await api.post(`/lms/student/notifications/${item.id}/read`); setData(v => ({ ...v, notifications: v.notifications.map(n => n.id === item.id ? { ...n, read_at: new Date().toISOString() } : n) })) }
  }
  const readAll = async () => { await api.post('/lms/student/notifications/read-all'); setData(v => ({ ...v, notifications: v.notifications.map(n => ({ ...n, read_at: n.read_at || new Date().toISOString() })) })) }
  const rows = data[tab]
  return <main className="page" style={{ maxWidth: 960, margin: '0 auto', padding: '2rem 1rem' }}>
    <header className="dash-hero"><p className="eyebrow">STUDENT LMS</p><h1>Updates</h1><p>Announcements, course reminders and calendar dates for your assigned courses.</p><Link className="btn btn-ghost" to="/lms">Back to LMS</Link></header>
    <nav aria-label="Updates sections" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '1.5rem 0' }}>{[['announcements','Announcements'],['notifications','Notifications'],['calendar','Calendar']].map(([id,label]) => <button key={id} className={`btn ${tab === id ? '' : 'btn-ghost'}`} onClick={() => setTab(id)}>{label}{id === 'notifications' && data.notifications.filter(n => !n.read_at).length ? ` (${data.notifications.filter(n => !n.read_at).length})` : ''}</button>)}</nav>
    {tab === 'notifications' && <button className="btn btn-ghost" onClick={readAll} disabled={!data.notifications.some(n => !n.read_at)}>Mark all read</button>}
    {loading && <p style={{ marginTop: 20 }}>Loading updates…</p>}
    {error && <div className="card" style={{ padding: 20, marginTop: 20 }}><p className="error-message">{error}</p><button className="btn" onClick={load}>Retry</button></div>}
    {!loading && !error && !rows.length && <div className="card" style={{ padding: '2rem', marginTop: 20 }}><h2>Nothing here yet</h2><p>New updates appear when a teacher publishes course material or sends an announcement.</p></div>}
    {!loading && !error && <section style={{ display: 'grid', gap: 12, marginTop: 20 }}>{tab === 'announcements' && rows.map(item => <article className="card" key={item.id} style={{ padding: 20, borderLeft: item.read_at ? undefined : '4px solid var(--accent-primary)' }} onClick={() => openAnnouncement(item)}><small>{item.course_title} · {dateTime(item.published_at)}</small><h2 style={{ fontSize: '1.2rem' }}>{item.title}</h2><p>{item.message}</p><small>{item.read_at ? 'Read' : 'Unread — open to mark as read'}</small></article>)}{tab === 'notifications' && rows.map(item => <article className="card" key={item.id} style={{ padding: 18, borderLeft: item.read_at ? undefined : '4px solid var(--accent-primary)' }}><button onClick={() => readNotification(item)} className="btn btn-ghost" style={{ float: 'right' }}>{item.read_at ? 'Read' : 'Mark read'}</button><h2 style={{ fontSize: '1.1rem' }}>{item.title}</h2><p>{item.message}</p><small>{dateTime(item.created_at)}</small>{item.link && <p><Link to={item.link}>Open related LMS page</Link></p>}</article>)}{tab === 'calendar' && rows.map(item => <article className="card" key={`${item.type}-${item.id}`} style={{ padding: 18 }}><small>{item.type === 'assessment' ? 'Assessment' : 'Course event'} · {item.course_title}</small><h2 style={{ fontSize: '1.1rem' }}>{item.title}</h2><p>{dateTime(item.starts_at)}{item.ends_at ? ` — ${dateTime(item.ends_at)}` : ''}</p>{item.type === 'assessment' && <Link to="/lms/assessments">View assessment</Link>}</article>)}</section>}
  </main>
}
