import { useState, useEffect, useCallback, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { adminApi } from '../utils/api'
import toast from 'react-hot-toast'
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts'
import * as XLSX from 'xlsx'
import StudentAnswersTab from '../components/StudentAnswersTab'
import { calculateAchievements } from '../utils/achievements'

const LEVELS = ['beginner','l1','l2','l3','l4','l5','l6','l7','l8','alumni','gm']
const LEVEL_LABELS = {
  beginner: 'Beginner',
  l1: 'Level 1',
  l2: 'Level 2',
  l3: 'Level 3',
  l4: 'Level 4',
  l5: 'Level 5',
  l6: 'Level 6',
  l7: 'Level 7',
  l8: 'Level 8',
  alumni: 'Alumni',
  gm: 'Grand Master (GM)'
}

const isMultiLineRequired = (level, day) => {
  const normLevel = String(level).toLowerCase().trim();
  const dNum = parseInt(day, 10);
  if (normLevel === 'l1' || normLevel === 'beginner') return true;
  if (dNum === 5) return true;
  return false;
};

const FormPreview = ({ questionJson }) => {
  try {
    const parsed = typeof questionJson === 'string' ? JSON.parse(questionJson) : questionJson
    if (!parsed || typeof parsed !== 'object') {
      return <div style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>{String(questionJson)}</div>
    }

    let items = []
    if (Array.isArray(parsed.items)) {
      items = parsed.items
    } else if (Array.isArray(parsed)) {
      items = parsed
    } else {
      return <div style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>{parsed.title || String(questionJson)}</div>
    }

    return (
      <div style={{
        marginTop: '0.75rem',
        padding: '1rem',
        background: 'rgba(255,255,255,0.015)',
        borderRadius: '8px',
        border: '1px solid var(--border)',
        display: 'flex',
        flexDirection: 'column',
        gap: '1rem',
        width: '100%',
      }}>
        {items.map((item, idx) => {
          if (item.type === 'section_header') {
            return (
              <div key={item.id || idx} style={{
                background: 'rgba(255,122,0,0.08)',
                borderLeft: '4px solid var(--primary)',
                padding: '0.5rem 0.8rem',
                fontSize: '0.85rem',
                fontWeight: 600,
                color: 'var(--primary)',
                borderRadius: '4px',
              }}>
                📁 Section: {item.title || 'Untitled Section'}
              </div>
            )
          }
          if (item.type === 'image_only') {
            return (
              <div key={item.id || idx} style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '0.5rem',
                padding: '0.5rem',
                background: 'rgba(255,255,255,0.01)',
                borderRadius: '6px',
                border: '1px dotted var(--border)'
              }}>
                {item.image && (
                  <img src={item.image} alt="Block" style={{ maxHeight: '100px', maxWidth: '100%', objectFit: 'contain', alignSelf: 'flex-start', borderRadius: '4px' }} />
                )}
                {item.description && (
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontStyle: 'italic' }}>
                    ℹ️ Image Description: {item.description}
                  </div>
                )}
              </div>
            )
          }
          if (item.type === 'question') {
            return (
              <div key={item.id || idx} style={{
                fontSize: '0.9rem',
                color: 'var(--text-main)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.4rem',
                paddingBottom: '0.75rem',
                borderBottom: '1px solid rgba(255,255,255,0.04)'
              }}>
                <div style={{ fontWeight: 600, display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
                  <span>Q{idx + 1}: {item.questionText || <em style={{ color: 'var(--text-muted)' }}>[Empty Question]</em>}</span>
                  <span className="badge badge-muted" style={{ fontSize: '0.65rem', textTransform: 'capitalize' }}>
                    {String(item.questionType).replace('_', ' ')}
                  </span>
                </div>
                {item.image && (
                  <img src={item.image} alt="Q Visual" style={{ maxHeight: '80px', maxWidth: '100%', objectFit: 'contain', alignSelf: 'flex-start', borderRadius: '4px', margin: '0.2rem 0' }} />
                )}
                {item.options && item.options.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', marginLeft: '1rem' }}>
                    {item.options.map(opt => (
                      <div key={opt.id} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                        <span style={{ fontSize: '0.5rem' }}>●</span>
                        <span>{opt.text}</span>
                        {opt.image && (
                          <img src={opt.image} alt={opt.text} style={{ maxHeight: '35px', borderRadius: '2px', border: '1px solid var(--border)' }} />
                        )}
                      </div>
                    ))}
                  </div>
                )}
                <div style={{ fontSize: '0.8rem', color: 'var(--success)', fontWeight: 600, marginTop: '0.2rem' }}>
                  Correct Answer:{' '}
                  {Array.isArray(item.correctAnswer)
                    ? item.correctAnswer.join(', ')
                    : (item.correctAnswer ? String(item.correctAnswer) : <em style={{ color: 'var(--text-muted)' }}>None (manual check)</em>)
                  }
                </div>
              </div>
            )
          }
          return null
        })}
      </div>
    )
  } catch (e) {
    return <div style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>{String(questionJson)}</div>
  }
}

function StatCard({ icon, label, value, color }) {
  return (
    <div className="stat-card stat-card--gold card-shiny">
      <div className="stat-card__icon">{icon}</div>
      <div className="stat-card__value">{value}</div>
      <div className="stat-card__label">{label}</div>
    </div>
  )
}

/* ──────────────────────────────────────────────────────────────────────────────
   OVERVIEW TAB
────────────────────────────────────────────────────────────────────────────── */
function OverviewTab() {
  const navigate = useNavigate()
  const [stats, setStats] = useState(null)
  const [lmsCourses, setLmsCourses] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    Promise.all([adminApi.get('/admin/stats'), adminApi.get('/lms/teacher/courses')])
      .then(([legacy, lms]) => { setStats(legacy.data); setLmsCourses(lms.data); setLoading(false) })
      .catch(() => setLoading(false))
  }, [])

  if (loading) return <div className="loading-screen" style={{ minHeight: 'unset', height: 300 }}><div className="spinner" /></div>
  if (!stats) return null

  const totalStudents = stats.totalStudents?.reduce((s, r) => s + parseInt(r.count), 0) || 0

  return (
    <div className="animate-slide-up">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
        <h1 style={{ fontSize: '1.6rem', margin: 0 }}>Dashboard Overview</h1>
        <button className="btn btn-admin btn-sm" onClick={() => navigate('/leaderboard')}>🏆 View Weekly Leaderboard</button>
      </div>

      <section className="card" style={{ padding: '1.25rem', marginBottom: '1.5rem', borderTop: '3px solid var(--primary)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'baseline' }}><div><p className="eyebrow">LMS OVERVIEW</p><h2 style={{ margin: 0 }}>Course management</h2><p style={{ color: 'var(--text-secondary)' }}>LMS assignments and learning activity are separate from the legacy challenge records below.</p></div><button className="btn btn-ghost" onClick={() => navigate('/admin/lms/courses')}>Open all LMS courses</button></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(190px,1fr))', gap: 12, marginTop: 16 }}>{lmsCourses.map(course => <article key={course.id} style={{ padding: 14, background: 'var(--bg-elevated)', borderRadius: 10, border: '1px solid var(--border)' }}><strong>Level {course.level_number}</strong><small style={{ display: 'block', marginTop: 4 }}>{course.title}</small><p style={{ margin: '10px 0', fontSize: '.85rem' }}>{course.assigned_students} assigned · {course.published_lessons} lessons</p><div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><button className="btn btn-ghost btn-sm" onClick={() => navigate(`/admin/lms/courses/${course.id}/students`)}>Students</button><button className="btn btn-ghost btn-sm" onClick={() => navigate(`/admin/lms/courses/${course.id}/performance`)}>Performance</button></div></article>)}</div>
        {!lmsCourses.length && <p style={{ marginTop: 16 }}>No LMS courses could be loaded. Check the administrator session and LMS database migration.</p>}
      </section>

      <h2 style={{ fontSize: '1.1rem', margin: '1.5rem 0 1rem' }}>Legacy BrainMantra overview</h2>

      <div className="stat-grid" style={{ marginBottom: '2rem' }}>
        <StatCard icon="👥" label="Total Students" value={totalStudents} />
        <StatCard icon="📅" label="Active Today" value={stats.activeToday} color="var(--accent-teal)" />
        <StatCard icon="✅" label="Completed Today" value={stats.completedToday} color="var(--success)" />
        <StatCard icon="⚡" label="XP Distributed Today" value={stats.xpToday} color="var(--accent-gold)" />
        <StatCard icon="⏳" label="Pending Teacher Days" value={stats.pendingTeacherDays?.length || 0} color="var(--warning)" />
      </div>

      {/* Per-level breakdown */}
      <div className="card" style={{ marginBottom: '1.5rem' }}>
        <h3 style={{ marginBottom: '1rem', fontSize: '1rem' }}>Students Per Level</h3>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
          {(stats.totalStudents || []).map(r => (
            <div key={r.level} style={{ padding: '0.5rem 1rem', background: 'var(--bg-elevated)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)' }}>
              <span style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>{LEVEL_LABELS[r.level] || r.level}: </span>
              <strong style={{ color: 'var(--primary-light)' }}>{r.count}</strong>
            </div>
          ))}
        </div>
      </div>

      {/* Pending teacher alerts */}
      {stats.pendingTeacherDays?.length > 0 && (
        <div className="alert alert-warning">
          <span>⚠️</span>
          <div>
            <strong>Teacher questions not yet submitted:</strong>
            <div style={{ marginTop: '0.5rem', display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
              {stats.pendingTeacherDays.map(p => (
                <span key={`${p.level}-${p.day_number}`} className="badge badge-warning">
                  {LEVEL_LABELS[p.level] || p.level} · Day {p.day_number}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/* ──────────────────────────────────────────────────────────────────────────────
   STUDENTS TAB
────────────────────────────────────────────────────────────────────────────── */
function StudentsTab() {
  const [students, setStudents] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [filterLevel, setFilterLevel] = useState('')
  const [selected, setSelected] = useState(null)
  const [selectedDays, setSelectedDays] = useState([])
  const [dayLoading, setDayLoading] = useState(false)
  const [showCredsModal, setShowCredsModal] = useState(false)
  const [credUsername, setCredUsername] = useState('')
  const [credPassword, setCredPassword] = useState('')
  const [credSaving, setCredSaving] = useState(false)

  // Add Student states
  const [showAddModal, setShowAddModal] = useState(false)
  const [newName, setNewName] = useState('')
  const [newMobile, setNewMobile] = useState('')
  const [newLevel, setNewLevel] = useState('l1')
  const [newUsername, setNewUsername] = useState('')
  const [newSaving, setNewSaving] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [usernameAutoFilled, setUsernameAutoFilled] = useState(true)

  // Auto-generate login ID from name whenever name changes (unless admin edited manually)
  const generateUsernameFromName = (name) =>
    name.trim().toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '')

  useEffect(() => {
    if (usernameAutoFilled) {
      setNewUsername(generateUsernameFromName(newName))
    }
  }, [newName, usernameAutoFilled])

  const handleSyncSheet = async () => {
    if (!window.confirm('This will pull students from the Google Sheet and generate passwords for new/missing students. Proceed?')) return
    setSyncing(true)
    try {
      const res = await adminApi.post('/admin/students/sync')
      toast.success(`Synced! ${res.data.addedCount} added, ${res.data.updatedCount} updated, ${res.data.deletedCount} deleted.`)
      fetchStudents()
    } catch (err) {
      toast.error('Failed to sync students from sheet.')
    } finally {
      setSyncing(false)
    }
  }

  const fetchStudents = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      if (search) params.append('search', search)
      if (filterLevel) params.append('level', filterLevel)
      const res = await adminApi.get(`/admin/students?${params}`)
      setStudents(res.data.students || [])
    } catch { toast.error('Failed to load students.') }
    finally { setLoading(false) }
  }, [search, filterLevel])

  useEffect(() => { fetchStudents() }, [fetchStudents])

  const openStudent = async (s) => {
    setSelected(s); setDayLoading(true)
    setCredUsername(s.username || '')
    setCredPassword('')
    try {
      const res = await adminApi.get(`/admin/students/${s.id}`)
      setSelectedDays(res.data.days || [])
    } catch { toast.error('Could not load student history.') }
    finally { setDayLoading(false) }
  }

  const handleSaveCredentials = async (e) => {
    e.preventDefault()
    if (!credUsername || !credPassword) {
      toast.error('Both Username and Password are required.')
      return
    }
    setCredSaving(true)
    try {
      await adminApi.post(`/admin/students/${selected.id}/credentials`, {
        username: credUsername,
        password: credPassword
      })
      toast.success('Credentials saved successfully.')
      setSelected(prev => ({ ...prev, username: credUsername.trim().toLowerCase() }))
      setStudents(prev => prev.map(st => st.id === selected.id ? { ...st, username: credUsername.trim().toLowerCase() } : st))
      setShowCredsModal(false)
      setCredPassword('')
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save credentials.')
    } finally {
      setCredSaving(false)
    }
  }

  const handleAddStudent = async (e) => {
    e.preventDefault()
    if (!newName || !newMobile || !newLevel || !newUsername) {
      toast.error('All fields are required.')
      return
    }
    if (!/^\d{10}$/.test(newMobile)) {
      toast.error('Mobile number must be exactly 10 digits.')
      return
    }
    setNewSaving(true)
    try {
      await adminApi.post('/admin/students', {
        name: newName,
        mobile: newMobile,
        level: newLevel,
        username: newUsername
      })
      toast.success('Student added successfully.')
      fetchStudents()
      setShowAddModal(false)
      setNewName('')
      setNewMobile('')
      setNewLevel('l1')
      setNewUsername('')
      setUsernameAutoFilled(true)
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to add student.')
    } finally {
      setNewSaving(false)
    }
  }

  const getStatusIcon = (days, idx) => {
    const d = days.find(d => d.day_number === idx + 1)
    if (!d) return { icon: '○', cls: 'day-card--locked', title: 'Locked' }
    if (d.completed) return { icon: '✓', cls: 'day-card--completed', title: `Done — ${d.accuracy}% accuracy` }
    if (d.opened) return { icon: '⏳', cls: 'day-card--progress', title: 'Opened, not completed' }
    return { icon: '○', cls: '', title: 'Not started' }
  }

  if (selected) {
    const completedCount = selectedDays.filter(d => d.completed).length
    const achievements = calculateAchievements(selectedDays, selected.streak, selected.longest_streak)
    const earnedBadges = achievements.filter(b => b.earned)

    return (
      <div className="animate-slide-up">
        <button className="btn btn-ghost btn-sm" style={{ marginBottom: '1.5rem' }} onClick={() => setSelected(null)}>
          ← Back to All Students
        </button>
        <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap' }}>
          <div style={{ width: 56, height: 56, borderRadius: '50%', background: 'var(--primary-glow)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.5rem' }}>
            {selected.name[0]}
          </div>
          <div>
            <h2 style={{ fontSize: '1.3rem', marginBottom: '0.2rem' }}>{selected.name}</h2>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
              {selected.mobile} · {LEVEL_LABELS[selected.level] || selected.level} · 
              🔥 {selected.streak} streak · ⚡ {selected.xp_total} XP
            </p>
            <p style={{ marginTop: '0.5rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
              <strong>Login ID:</strong> {selected.username || <em style={{ color: 'var(--text-muted)' }}>Not Set</em>}
              {' | '}
              <strong>Password:</strong> {selected.plain_password || <em style={{ color: 'var(--text-muted)' }}>Not Set</em>}
            </p>
          </div>
          <div style={{ marginLeft: 'auto' }}>
            <button className="btn btn-primary btn-sm" onClick={() => setShowCredsModal(true)}>
              🔑 Set Login ID & Password
            </button>
          </div>
        </div>

        {dayLoading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '2rem' }}><div className="spinner" /></div>
        ) : (
          <div>
            <h3 style={{ marginBottom: '1rem', fontSize: '1rem', color: 'var(--text-secondary)' }}>100-Day Grid</h3>
            <div style={{ 
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))',
              gap: '12px',
              marginBottom: '1.5rem' 
            }}>
              {Array.from({ length: 100 }, (_, i) => {
                const dayNum = i + 1
                const dayRecord = selectedDays.find(d => d.day_number === dayNum)
                const { icon, cls, title } = getStatusIcon(selectedDays, i)
                
                const sectionData = dayRecord?.section_data || {}
                const sections = Object.keys(sectionData)

                const SECTION_LABELS = {
                  p1: 'Abacus',
                  p2: 'Visual',
                  p3: 'Mul',
                  p4: '2 Steps'
                }

                return (
                  <div key={i} className={`day-card ${cls}`} title={title} style={{ 
                    cursor: 'default', 
                    aspectRatio: 'auto', 
                    padding: '0.75rem', 
                    minHeight: '80px', 
                    display: 'flex', 
                    flexDirection: 'column', 
                    gap: '0.5rem',
                    alignItems: 'stretch'
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span className="day-card__num" style={{ fontSize: '0.9rem' }}>Day {dayNum}</span>
                      <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                        {sections.length > 0 && (
                          <button 
                            className="btn btn-ghost btn-sm" 
                            style={{ padding: '0 0.4rem', fontSize: '1rem', color: 'var(--text-muted)' }}
                            title="Reset Paper"
                            onClick={async () => {
                              if (!window.confirm(`Are you sure you want to reset Day ${dayNum} for ${selected.name}? This will delete all answers and XP for this day.`)) return;
                              try {
                                await adminApi.delete(`/admin/students/${selected.id}/progress/${dayNum}/reset`);
                                toast.success(`Day ${dayNum} reset successfully.`);
                                const res = await adminApi.get(`/admin/students/${selected.id}`);
                                setSelectedDays(res.data.days || []);
                              } catch (err) {
                                toast.error('Failed to reset paper.');
                              }
                            }}
                          >
                            🔄
                          </button>
                        )}
                        <span className="day-card__emoji" style={{ fontSize: '1rem' }}>{icon}</span>
                      </div>
                    </div>
                    
                    {sections.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                        {sections.map(sec => {
                          const sd = sectionData[sec]
                          const secAcc = sd.questionCount > 0 ? Math.round((sd.correct / sd.questionCount) * 100) : 0
                          const color = secAcc >= 80 ? 'var(--success)' : secAcc >= 50 ? 'var(--warning)' : 'var(--error)'
                          const label = SECTION_LABELS[sec] || sec.toUpperCase()
                          
                          return (
                            <div key={sec} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.7rem' }}>
                              <span style={{ color: 'var(--text-secondary)' }}>{label}</span>
                              <span style={{ color, fontWeight: 'bold' }}>{sd.correct ?? 0}/{sd.questionCount ?? 0}</span>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>

            {/* Stats */}
            <div className="stat-grid">
              <StatCard icon="✓" label="Days Completed" value={selectedDays.filter(d => d.completed).length} color="var(--success)" />
              <StatCard icon="🎯" label="Avg Accuracy" value={(() => {
                let sumAcc = 0;
                let count = 0;
                selectedDays.forEach(d => {
                  if (d.section_data) {
                    try {
                      const sd = typeof d.section_data === 'string' ? JSON.parse(d.section_data) : d.section_data;
                      Object.values(sd).forEach(sec => {
                        if (sec && sec.status === 'done') {
                          if (sec.accuracy !== undefined) {
                            sumAcc += sec.accuracy;
                            count++;
                          } else if (sec.questionCount > 0) {
                            sumAcc += (sec.correct / sec.questionCount) * 100;
                            count++;
                          }
                        }
                      });
                    } catch(e) {}
                  }
                });
                return count > 0 ? Math.round(sumAcc / count) + '%' : '—';
              })()} />
              <StatCard icon="⚡" label="Total XP" value={selected.xp_total} color="var(--accent-gold)" />
              <StatCard icon="⏱" label="Total Time Spent" value={(() => {
                let totalSecs = 0;
                selectedDays.forEach(d => {
                  if (d.section_data) {
                    try {
                      const sd = typeof d.section_data === 'string' ? JSON.parse(d.section_data) : d.section_data;
                      Object.values(sd).forEach(sec => {
                        if (sec.timeTaken) totalSecs += parseInt(sec.timeTaken, 10) || 0;
                      });
                    } catch(e) {}
                  }
                });
                const hrs = Math.floor(totalSecs / 3600);
                const mins = Math.floor((totalSecs % 3600) / 60);
                return hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
              })()} />
              <StatCard icon="🔥" label="Best Streak" value={selected.longest_streak || selected.streak} color="var(--warning)" />
            </div>

            {/* Growth Chart */}
            <h3 style={{ marginTop: '2rem', marginBottom: '1rem', fontSize: '1rem', color: 'var(--text-secondary)' }}>Performance Growth</h3>
            {selectedDays.filter(d => d.completed).length > 0 ? (
              <div style={{ height: '300px', width: '100%', background: 'var(--bg-elevated)', padding: '1rem', borderRadius: 'var(--radius-lg)' }}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={selectedDays.filter(d => d.completed)} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="day_number" label={{ value: 'Day', position: 'insideBottomRight', offset: -5 }} />
                    <YAxis yAxisId="left" domain={[0, 100]} />
                    <YAxis yAxisId="right" orientation="right" />
                    <Tooltip contentStyle={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)' }} />
                    <Legend />
                    <Line yAxisId="left" type="monotone" dataKey="accuracy" stroke="#10b981" name="Accuracy %" strokeWidth={3} />
                    <Line yAxisId="right" type="monotone" dataKey="xp_earned" stroke="#8b5cf6" name="XP Earned" strokeWidth={3} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p style={{ color: 'var(--text-muted)' }}>No completed days yet for a growth chart.</p>
            )}
            
            {/* Earned Badges */}
            {earnedBadges.length > 0 && (
              <div style={{ marginTop: '2rem' }}>
                <h3 style={{ marginBottom: '1rem', fontSize: '1rem', color: 'var(--text-secondary)' }}>🏆 Earned Badges ({earnedBadges.length})</h3>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
                  {earnedBadges.map(b => (
                    <div
                      key={b.id}
                      title={b.desc}
                      style={{
                        display: 'flex', alignItems: 'center', gap: '0.5rem',
                        background: 'rgba(255,122,0,0.06)', border: '1px solid rgba(255,122,0,0.25)',
                        borderRadius: 12, padding: '0.5rem 0.9rem',
                        boxShadow: '0 4px 16px rgba(255,122,0,0.1)',
                      }}
                    >
                      <span style={{ fontSize: '1.3rem', filter: 'drop-shadow(0 0 6px rgba(255,122,0,0.5))' }}>{b.icon}</span>
                      <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--primary-bright)' }}>{b.title}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

          </div>
        )}
        
        {showCredsModal && (
          <div className="modal-backdrop" style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
            <div className="card animate-pop" style={{ maxWidth: 400, width: '90%', padding: '2rem', background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)' }}>
              <h3 style={{ marginBottom: '1rem', fontSize: '1.2rem', color: 'var(--text-primary)' }}>Set Login Credentials</h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '1.5rem' }}>
                Assign a unique Login ID (Username) and Password for <strong>{selected.name}</strong>.
              </p>
              <form onSubmit={handleSaveCredentials}>
                <div className="form-group">
                  <label className="form-label" style={{ color: 'var(--text-secondary)' }}>Login ID (Username)</label>
                  <input
                    className="form-input"
                    type="text"
                    required
                    placeholder="e.g. rahul_abacus"
                    value={credUsername}
                    onChange={e => setCredUsername(e.target.value)}
                    autoFocus
                  />
                </div>
                <div className="form-group" style={{ marginTop: '1rem' }}>
                  <label className="form-label" style={{ color: 'var(--text-secondary)' }}>Password</label>
                  <input
                    className="form-input"
                    type="password"
                    required
                    placeholder="e.g. password123"
                    value={credPassword}
                    onChange={e => setCredPassword(e.target.value)}
                  />
                </div>
                <div style={{ display: 'flex', gap: '0.75rem', marginTop: '2rem', justifyContent: 'flex-end' }}>
                  <button type="button" className="btn btn-ghost" onClick={() => { setShowCredsModal(false); setCredPassword(''); }}>
                    Cancel
                  </button>
                  <button type="submit" className="btn btn-primary" disabled={credSaving}>
                    {credSaving ? 'Saving...' : 'Save Credentials'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="animate-slide-up">
      <div style={{ display: 'flex', gap: '1rem', marginBottom: '1.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <h1 style={{ fontSize: '1.6rem', flex: 1 }}>Students</h1>
        <button className="btn btn-secondary" onClick={handleSyncSheet} disabled={syncing}>
          {syncing ? 'Syncing...' : '🔄 Sync from Sheet'}
        </button>
        <button className="btn btn-primary" onClick={() => setShowAddModal(true)}>
          ➕ Add Student
        </button>
      </div>
      <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1.5rem', flexWrap: 'wrap' }}>
        <div className="search-input" style={{ flex: 1, minWidth: 200 }}>
          <span className="search-input__icon">🔍</span>
          <input placeholder="Search name or mobile..." value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <select value={filterLevel} onChange={e => setFilterLevel(e.target.value)} style={{ width: 160 }}>
          <option value="">All Levels</option>
          {LEVELS.map(l => <option key={l} value={l}>{LEVEL_LABELS[l]}</option>)}
        </select>
      </div>

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '2rem' }}><div className="spinner" /></div>
      ) : (
        <div style={{ overflowX: 'auto', background: 'var(--bg-card)', borderRadius: 'var(--radius-lg)', border: '1px solid var(--border)' }}>
          <table className="data-table">
            <thead><tr><th>Name</th><th>Mobile</th><th>Level</th><th>Login / Pass</th><th>Streak</th><th>XP</th><th>Days Done</th><th>Last Active</th><th></th></tr></thead>
            <tbody>
              {students.map(s => (
                <tr key={s.id}>
                  <td style={{ fontWeight: 600 }}>
                    {s.name}
                    {s.is_struggling && (
                      <span title={s.struggling_reason} style={{ marginLeft: '0.5rem', cursor: 'help' }}>⚠️</span>
                    )}
                  </td>
                  <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                    <span>{s.mobile}</span>
                    <a
                      href={`https://wa.me/${(s.mobile || '').replace(/\D/g, '').length === 10 ? '91' + (s.mobile || '').replace(/\D/g, '') : (s.mobile || '').replace(/\D/g, '')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Chat on WhatsApp"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: '#25D366',
                        transition: 'transform 0.2s ease',
                      }}
                      onMouseEnter={e => e.currentTarget.style.transform = 'scale(1.2)'}
                      onMouseLeave={e => e.currentTarget.style.transform = 'scale(1)'}
                    >
                      <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
                        <path d="M12.012 2C6.48 2 2 6.48 2 12.012c0 1.765.46 3.42 1.258 4.908L2 22.012l5.244-1.374A9.957 9.957 0 0012.012 22c5.532 0 10.012-4.48 10.012-10.012S17.544 2 12.012 2zm0 18.024c-1.616 0-3.136-.42-4.464-1.152l-.324-.192-3.324.87.882-3.216-.216-.348a8.03 8.03 0 01-1.224-4.29A8.025 8.025 0 0112.012 4c4.422 0 8.022 3.6 8.022 8.022s-3.6 8.022-8.022 8.022z"/>
                        <path d="M15.93 13.914c-.216-.108-1.272-.624-1.47-.702-.198-.078-.342-.114-.486.108-.144.216-.558.702-.684.846-.126.138-.252.156-.468.048a5.9 5.9 0 01-1.74-1.074 6.51 6.51 0 01-1.206-1.5c-.126-.216-.012-.336.096-.444.096-.096.216-.252.324-.378.108-.126.144-.216.216-.36.072-.144.036-.27-.018-.378-.054-.108-.486-1.17-.666-1.602-.174-.426-.354-.366-.486-.372-.126-.006-.27-.006-.414-.006-.144 0-.378.054-.576.27-.198.216-.756.738-.756 1.794s.774 2.076.882 2.22c.108.144 1.524 2.328 3.69 3.264.516.222.918.354 1.23.456.522.162.996.138 1.374.084.42-.06 1.272-.522 1.452-1.02.18-.498.18-.924.126-1.02-.054-.096-.198-.156-.414-.264z"/>
                      </svg>
                    </a>
                  </td>
                  <td><span className="badge badge-info">{LEVEL_LABELS[s.level] || s.level}</span></td>
                  <td style={{ fontSize: '0.85rem' }}>
                    <div style={{ color: 'var(--primary-light)' }}>{s.username || '—'}</div>
                    <div style={{ color: 'var(--text-muted)' }}>{s.plain_password || '—'}</div>
                  </td>
                  <td><span style={{ color: 'var(--warning)' }}>🔥 {s.streak}</span></td>
                  <td><span style={{ color: 'var(--accent-gold)' }}>⚡ {s.xp_total}</span></td>
                  <td>{s.days_completed ?? 0}</td>
                  <td style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                    {s.last_active ? new Date(s.last_active).toLocaleDateString() : '—'}
                  </td>
                  <td><button className="btn btn-ghost btn-sm" onClick={() => openStudent(s)}>View →</button></td>
                </tr>
              ))}
              {students.length === 0 && <tr><td colSpan={8} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '2rem' }}>No students found.</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {showAddModal && (
        <div className="modal-backdrop" style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
          <div className="card animate-pop" style={{ maxWidth: 450, width: '90%', padding: '2rem', background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)' }}>
            <h3 style={{ marginBottom: '1rem', fontSize: '1.2rem', color: 'var(--text-primary)' }}>Add New Student</h3>
            <form onSubmit={handleAddStudent}>
              <div className="form-group">
                <label className="form-label" style={{ color: 'var(--text-secondary)' }}>Full Name</label>
                <input className="form-input" type="text" required placeholder="e.g. Rahul Sharma" value={newName} onChange={e => setNewName(e.target.value)} />
              </div>
              <div className="form-group" style={{ marginTop: '0.75rem' }}>
                <label className="form-label" style={{ color: 'var(--text-secondary)' }}>Mobile Number</label>
                <input className="form-input" type="tel" maxLength={10} required placeholder="10-digit mobile" value={newMobile} onChange={e => setNewMobile(e.target.value.replace(/\D/g, ''))} />
              </div>
              <div className="form-group" style={{ marginTop: '0.75rem' }}>
                <label className="form-label" style={{ color: 'var(--text-secondary)' }}>Level</label>
                <select value={newLevel} onChange={e => setNewLevel(e.target.value)} style={{ width: '100%' }}>
                  {LEVELS.map(l => <option key={l} value={l}>{LEVEL_LABELS[l]}</option>)}
                </select>
              </div>
              <div className="form-group" style={{ marginTop: '0.75rem' }}>
                <label className="form-label" style={{ color: 'var(--text-secondary)' }}>
                  Login ID (Username)
                  {usernameAutoFilled && <span style={{ fontSize: '0.75rem', color: '#f5a623', marginLeft: '0.5rem' }}>● auto-filled from name</span>}
                </label>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <input
                    className="form-input"
                    type="text"
                    required
                    placeholder="e.g. rahul_sharma"
                    value={newUsername}
                    onChange={e => {
                      setNewUsername(e.target.value)
                      setUsernameAutoFilled(false)
                    }}
                    style={{ flex: 1 }}
                  />
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ fontSize: '0.8rem', padding: '0.4rem 0.75rem', whiteSpace: 'nowrap' }}
                    onClick={() => {
                      setNewUsername(generateUsernameFromName(newName))
                      setUsernameAutoFilled(true)
                    }}
                    title="Re-generate from name"
                  >
                    ↺ Reset
                  </button>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '0.75rem', marginTop: '2rem', justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setShowAddModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={newSaving}>
                  {newSaving ? 'Saving...' : 'Add Student'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

/* ──────────────────────────────────────────────────────────────────────────────
   TEACHERS TAB
────────────────────────────────────────────────────────────────────────────── */
function TeachersTab() {
  const [teachers, setTeachers] = useState([])
  const [search, setSearch] = useState('')
  const [selectedTeacher, setSelectedTeacher] = useState(null)
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState({ name: '', email: '', password: '', assigned_levels: [], is_active: true })
  const [saving, setSaving] = useState(false)

  const fetch = async () => {
    setLoading(true)
    try { const r = await adminApi.get('/admin/teachers'); setTeachers(r.data) }
    catch { toast.error('Failed to load teachers.') }
    finally { setLoading(false) }
  }

  useEffect(() => { fetch() }, [])

  const openCreate = () => { setEditing(null); setForm({ name: '', email: '', password: '', assigned_levels: [], is_active: true }); setShowForm(true) }
  const openEdit = (t) => { setEditing(t); setForm({ name: t.name, email: t.email, password: '', assigned_levels: [...new Set((t.assigned_levels || []).map(level => String(level).toLowerCase().replace('level ', '').replace(/^l/, '')).filter(level => /^(?:[1-9]|1[01])$/.test(level)))], is_active: t.is_active }); setShowForm(true) }

  const toggleLevel = (l) => {
    setForm(f => ({ ...f, assigned_levels: f.assigned_levels.includes(l) ? f.assigned_levels.filter(x => x !== l) : [...f.assigned_levels, l] }))
  }

  const handleSave = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      if (editing) await adminApi.put(`/admin/teachers/${editing.id}`, form)
      else await adminApi.post('/admin/teachers', form)
      toast.success(editing ? 'Teacher updated.' : 'Teacher created.')
      setShowForm(false); fetch()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not save.')
    } finally { setSaving(false) }
  }

  const handleDeactivate = async (id) => {
    if (!confirm('Deactivate this teacher?')) return
    try { await adminApi.delete(`/admin/teachers/${id}`); toast.success('Teacher deactivated.'); fetch() }
    catch { toast.error('Could not deactivate.') }
  }

  const handleReactivate = async (t) => {
    if (!confirm('Reactivate this teacher?')) return
    try {
      await adminApi.put(`/admin/teachers/${t.id}`, {
        name: t.name,
        email: t.email,
        assigned_levels: t.assigned_levels || [],
        is_active: true
      })
      toast.success('Teacher reactivated.')
      fetch()
    } catch { toast.error('Could not reactivate.') }
  }

  const visibleTeachers = teachers.filter(teacher => `${teacher.name} ${teacher.email} ${(teacher.lms_courses || []).map(course => course.title).join(' ')}`.toLowerCase().includes(search.toLowerCase()))
  return (
    <div className="animate-slide-up">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
        <div><h1 style={{ fontSize: '1.6rem', margin: 0 }}>Teachers & LMS course responsibilities</h1><p style={{ color: 'var(--text-secondary)' }}>Only administrators can change authorised LMS course levels.</p></div>
        <button className="btn btn-admin btn-sm" onClick={openCreate}>+ Add Teacher</button>
      </div>

      {showForm && (
        <div className="card" style={{ marginBottom: '1.5rem', borderColor: 'rgba(245,200,66,0.3)' }}>
          <h3 style={{ marginBottom: '1rem' }}>{editing ? 'Edit Teacher' : 'New Teacher'}</h3>
          <form onSubmit={handleSave}>
            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Name</label>
                <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required />
              </div>
              <div className="form-group">
                <label className="form-label">Email</label>
                <input type="email" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} required />
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">Password {editing && '(leave blank to keep current)'}</label>
              <input type="password" value={form.password} onChange={e => setForm(f => ({ ...f, password: e.target.value }))} {...(!editing ? { required: true } : {})} />
            </div>
            <div className="form-group">
              <label className="form-label">Authorised LMS courses</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.5rem' }}>
                {Array.from({ length: 11 }, (_, index) => String(index + 1)).map(l => (
                  <button key={l} type="button"
                    className={`btn btn-sm ${form.assigned_levels.includes(l) ? 'btn-primary' : 'btn-ghost'}`}
                    onClick={() => toggleLevel(l)}
                  >
                    Level {l}
                  </button>
                ))}
              </div>
            </div>
            <div className="form-group" style={{ marginTop: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <input type="checkbox" id="teacherActive" checked={form.is_active} onChange={e => setForm(f => ({ ...f, is_active: e.target.checked }))} />
              <label htmlFor="teacherActive" style={{ color: 'var(--text-secondary)' }}>Account is active</label>
            </div>
            <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1.5rem' }}>
              <button type="submit" className="btn btn-admin" disabled={saving}>
                {saving ? <div className="spinner spinner-sm" /> : '💾 Save'}
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setShowForm(false)}>Cancel</button>
            </div>
          </form>
        </div>
      )}

      <div className="card" style={{ padding: 14, marginBottom: 16 }}><label>Search teachers<input value={search} onChange={event => setSearch(event.target.value)} placeholder="Name, email, or LMS course" /></label></div>

      {selectedTeacher && <section className="card" style={{ padding: 18, marginBottom: 16 }}><div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}><div><h2 style={{ margin: 0 }}>{selectedTeacher.name}</h2><p>{selectedTeacher.email} · {selectedTeacher.is_active ? 'Active' : 'Inactive'}</p></div><button className="btn btn-ghost btn-sm" onClick={() => setSelectedTeacher(null)}>Close</button></div><h3>Authorised LMS courses</h3>{selectedTeacher.lms_courses?.length ? <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>{selectedTeacher.lms_courses.map(course => <span className="badge badge-info" key={course.id}>Level {course.level_number}: {course.title} · {course.assigned_students} students · {course.pending_grading || 0} pending</span>)}</div> : <p>No LMS course responsibilities assigned.</p>}<button className="btn btn-ghost btn-sm" style={{ marginTop: 12 }} onClick={() => openEdit(selectedTeacher)}>Edit course responsibilities</button></section>}

      {loading ? <div style={{ display: 'flex', justifyContent: 'center', padding: '2rem' }}><div className="spinner" /></div> : (
        <div style={{ overflowX: 'auto', background: 'var(--bg-card)', borderRadius: 'var(--radius-lg)', border: '1px solid var(--border)' }}>
          <table className="data-table">
            <thead><tr><th>Name</th><th>Email</th><th>Levels</th><th>Status</th><th>Created</th><th></th></tr></thead>
            <tbody>
              {visibleTeachers.map(t => (
                <tr key={t.id}>
                  <td style={{ fontWeight: 600 }}>{t.name}</td>
                  <td style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{t.email}</td>
                  <td>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem' }}>
                      {(t.lms_courses || []).map(course => <span key={course.id} className="badge badge-info">L{course.level_number}: {course.title}</span>)}
                      {!(t.lms_courses || []).length && <span style={{ color: 'var(--text-muted)' }}>No LMS courses</span>}
                    </div>
                  </td>
                  <td><span className={`badge ${t.is_active ? 'badge-success' : 'badge-error'}`}>{t.is_active ? 'Active' : 'Inactive'}</span></td>
                  <td style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{new Date(t.created_at).toLocaleDateString()}</td>
                  <td style={{ display: 'flex', gap: '0.5rem' }}>
                    <button className="btn btn-ghost btn-sm" onClick={() => setSelectedTeacher(t)}>Profile</button><button className="btn btn-ghost btn-sm" onClick={() => openEdit(t)}>Edit</button>
                    {t.is_active ? (
                      <button className="btn btn-sm" style={{ background: 'var(--error-bg)', color: 'var(--error)', border: '1px solid rgba(239,68,68,0.3)' }} onClick={() => handleDeactivate(t.id)}>Deactivate</button>
                    ) : (
                      <button className="btn btn-sm" style={{ background: 'rgba(16, 185, 129, 0.1)', color: 'var(--success)', border: '1px solid rgba(16, 185, 129, 0.3)' }} onClick={() => handleReactivate(t)}>Reactivate</button>
                    )}
                  </td>
                </tr>
              ))}
              {visibleTeachers.length === 0 && <tr><td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '2rem' }}>No teachers match this search.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

/* ──────────────────────────────────────────────────────────────────────────────
   QUESTION BANK TAB
────────────────────────────────────────────────────────────────────────────── */
function QuestionBankTab() {
  const [questions, setQuestions] = useState([])
  const [loading, setLoading] = useState(false)
  const [level, setLevel] = useState('l1')
  const [section, setSection] = useState('')

  const fetch = async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({ level })
      if (section) params.append('section', section)
      const r = await adminApi.get(`/admin/question-bank?${params}`)
      setQuestions(r.data)
    } catch { toast.error('Could not load question bank.') }
    finally { setLoading(false) }
  }

  useEffect(() => { fetch() }, [level, section])

  return (
    <div className="animate-slide-up">
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}><div><h1 style={{ fontSize: '1.6rem', margin: 0 }}>Legacy Challenge Question Bank</h1><p style={{ color: 'var(--text-secondary)' }}>Legacy questions remain separate from LMS course question banks.</p></div><button className="btn btn-ghost" onClick={() => window.location.assign('/admin/lms/courses')}>Open LMS course question banks</button></div>
      <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1.5rem', flexWrap: 'wrap' }}>
        <select value={level} onChange={e => setLevel(e.target.value)} style={{ width: 160 }}>
          {LEVELS.map(l => <option key={l} value={l}>{LEVEL_LABELS[l]}</option>)}
        </select>
        <select value={section} onChange={e => setSection(e.target.value)} style={{ width: 200 }}>
          <option value="">All Sections</option>
          {['abacus','bead_fun','activity','visual','multiplication','division','tables','form_the_question','teacher_input','teacher_day'].map(s => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '2rem' }}><div className="spinner" /></div>
      ) : (
        <div style={{ overflowX: 'auto', background: 'var(--bg-card)', borderRadius: 'var(--radius-lg)', border: '1px solid var(--border)' }}>
          <table className="data-table">
            <thead><tr><th>#</th><th>Section</th><th>Type</th><th>Question</th><th>Answer</th><th>Source</th></tr></thead>
            <tbody>
              {questions.map(q => (
                <tr key={q.id}>
                  <td style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>{q.question_index}</td>
                  <td><span className="badge badge-info">{q.section}</span></td>
                  <td><span className="badge badge-muted">{q.question_type}</span></td>
                  <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.85rem', maxWidth: 280 }}>
                    {q.question_type === 'add' || q.question_type === 'visual'
                      ? `[${(q.addends || []).join(', ')}]`
                      : `${q.operand1} ${q.operator} ${q.operand2}`}
                  </td>
                  <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, color: 'var(--success)' }}>{q.answer}</td>
                  <td style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{q.source_sheet} Q{q.source_question_number}</td>
                </tr>
              ))}
              {questions.length === 0 && <tr><td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '2rem' }}>No legacy questions match these filters. This does not affect the separate LMS question banks; no data has been seeded or changed.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}



const convertLegacyToFormItems = (questionVal, answerVal) => {
  let blocks = []
  try {
    blocks = typeof questionVal === 'string' ? JSON.parse(questionVal) : questionVal
  } catch (e) {
    return [{
      id: `q_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      type: 'question',
      questionType: 'short_answer',
      questionText: String(questionVal || ''),
      correctAnswer: String(answerVal || ''),
      image: '',
      options: []
    }]
  }

  if (!Array.isArray(blocks)) {
    return [{
      id: `q_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      type: 'question',
      questionType: 'short_answer',
      questionText: String(questionVal || ''),
      correctAnswer: String(answerVal || ''),
      image: '',
      options: []
    }]
  }

  let answers = []
  try {
    answers = typeof answerVal === 'string' ? JSON.parse(answerVal) : answerVal
    if (!Array.isArray(answers)) answers = [answerVal]
  } catch (e) {
    answers = [answerVal]
  }

  const items = []
  let ansIdx = 0

  blocks.forEach((block, index) => {
    if (block.type === 'text') {
      const nextBlock = blocks[index + 1]
      const hasBox = nextBlock && (nextBlock.type === 'box' || nextBlock.type === 'paragraph' || nextBlock.type === 'step')
      
      items.push({
        id: `item_${index}_${Math.random().toString(36).substr(2, 9)}`,
        type: 'question',
        questionType: hasBox && nextBlock.type === 'paragraph' ? 'paragraph' : 'short_answer',
        questionText: block.content || '',
        correctAnswer: hasBox ? String(answers[ansIdx++] || '') : '',
        image: '',
        options: []
      })
    } else if (block.type === 'image') {
      items.push({
        id: `item_${index}_${Math.random().toString(36).substr(2, 9)}`,
        type: 'image_only',
        image: block.content || '',
        description: 'Image description'
      })
    } else if (block.type === 'instruction' || block.type === 'example') {
      items.push({
        id: `item_${index}_${Math.random().toString(36).substr(2, 9)}`,
        type: 'section_header',
        title: block.type === 'example' ? '💡 Example' : 'Instruction',
        description: block.content || ''
      })
    } else if (block.type === 'options') {
      const options = (block.content || '').split(',').map((o, oi) => ({ id: `opt_${oi}`, text: o.trim(), image: '' }))
      items.push({
        id: `item_${index}_${Math.random().toString(36).substr(2, 9)}`,
        type: 'question',
        questionType: 'multiple_choice',
        questionText: 'Select an option:',
        options,
        correctAnswer: String(answers[ansIdx++] || ''),
        image: ''
      })
    } else if (block.type === 'box' || block.type === 'paragraph' || block.type === 'step') {
      const prevBlock = blocks[index - 1]
      const isConsumed = prevBlock && prevBlock.type === 'text'
      if (!isConsumed) {
        items.push({
          id: `item_${index}_${Math.random().toString(36).substr(2, 9)}`,
          type: 'question',
          questionType: block.type === 'paragraph' ? 'paragraph' : 'short_answer',
          questionText: 'Answer:',
          correctAnswer: String(answers[ansIdx++] || ''),
          image: '',
          options: []
        })
      }
    }
  })

  return items.length > 0 ? items : [{
    id: `q_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
    type: 'question',
    questionType: 'short_answer',
    questionText: '',
    correctAnswer: '',
    image: '',
    options: []
  }]
}

function CustomFormsTab() {
  const [qLevel, setQLevel] = useState('l1')
  const [qDay, setQDay] = useState('1')
  const [qSection, setQSection] = useState('abacus')
  const [formTitle, setFormTitle] = useState('Abacus Daily Challenge')
  const [formDescription, setFormDescription] = useState('Solve all questions step by step.')
  const [formItems, setFormItems] = useState([])
  const [qFormatExample, setQFormatExample] = useState('')
  const [editQId, setEditQId] = useState(null)
  const [qSaving, setQSaving] = useState(false)
  const [savedQuestions, setSavedQuestions] = useState([])
  const [loadingQ, setLoadingQ] = useState(false)

  const handleExcelImport = (e) => {
    const file = e.target.files[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = (evt) => {
      try {
        const bstr = evt.target.result
        const wb = XLSX.read(bstr, { type: 'binary' })
        const wsname = wb.SheetNames[0]
        const ws = wb.Sheets[wsname]
        const data = XLSX.utils.sheet_to_json(ws)
        
        const importedItems = data.map((row, idx) => {
          const qText = row.Question || row.question || ''
          const ans = row.Answer || row.answer || ''
          const qTypeRaw = String(row.Type || row.type || 'short_answer').toLowerCase()
          
          let questionType = 'short_answer'
          if (qTypeRaw.includes('paragraph') || qTypeRaw.includes('text')) {
            questionType = 'paragraph'
          } else if (qTypeRaw.includes('choice') || qTypeRaw.includes('radio') || qTypeRaw.includes('multiple')) {
            questionType = 'multiple_choice'
          } else if (qTypeRaw.includes('checkbox')) {
            questionType = 'checkbox'
          }

          let optionsList = []
          const optsRaw = row.Options || row.options
          if (optsRaw) {
            optionsList = String(optsRaw).split(',').map((optText, oIdx) => ({
              id: `opt_${Date.now()}_${idx}_${oIdx}`,
              text: optText.trim(),
              image: ''
            }))
          } else if (questionType === 'multiple_choice' || questionType === 'checkbox') {
            optionsList = [{ id: `opt_${Date.now()}_${idx}_0`, text: 'Option 1', image: '' }]
          }

          return {
            id: `q_${Date.now()}_${idx}_${Math.random().toString(36).substr(2, 5)}`,
            type: 'question',
            questionType,
            questionText: qText,
            correctAnswer: ans,
            image: '',
            options: optionsList
          }
        }).filter(item => item.questionText)

        setFormItems(prev => [...prev, ...importedItems])
        toast.success(`Imported ${importedItems.length} questions into the form!`)
      } catch (err) {
        toast.error('Failed to parse Excel file')
      }
    }
    reader.readAsBinaryString(file)
  }

  const loadQuestions = async () => {
    if (!qLevel) return
    setLoadingQ(true)
    try {
      const params = new URLSearchParams({ level: qLevel })
      if (qDay) params.append('day_number', qDay)
      const res = await adminApi.get(`/admin/teacher-questions?${params}`)
      setSavedQuestions(res.data)
    } catch {
      toast.error('Could not fetch questions.')
    } finally {
      setLoadingQ(false)
    }
  }

  const [localCustomSections, setLocalCustomSections] = useState([])
  const [previewingSection, setPreviewingSection] = useState(null)

  const getActiveSections = () => {
    const std = getTeacherSectionsForLevel(qLevel, qDay)
    
    // Create a map of saved section titles from savedQuestions
    const savedTitlesMap = {}
    savedQuestions.forEach(q => {
      if (q.level === qLevel && q.day_number === parseInt(qDay, 10)) {
        try {
          const parsed = typeof q.question === 'string' ? JSON.parse(q.question) : q.question
          if (parsed && parsed.title && !parsed.title.startsWith('Daily Challenge - Day') && parsed.title !== 'Abacus Daily Challenge') {
            savedTitlesMap[q.section] = parsed.title
          }
        } catch(e) {}
      }
    })

    // Map std sections to use saved title if exists
    const stdWithTitles = std.map(s => {
      return {
        value: s.value,
        label: savedTitlesMap[s.value] || s.label
      }
    })

    const customSecs = []
    
    // Merge database discovered custom sections
    savedQuestions.forEach(q => {
      if (q.level === qLevel && q.day_number === parseInt(qDay, 10)) {
        const isStd = std.some(s => s.value === q.section)
        const isAlreadyAdded = customSecs.some(s => s.value === q.section)
        if (!isStd && !isAlreadyAdded) {
          const label = savedTitlesMap[q.section] || q.section
          customSecs.push({ value: q.section, label })
        }
      }
    })

    // Merge local unsaved custom sections
    localCustomSections.forEach(localSec => {
      const isStd = std.some(s => s.value === localSec.value)
      const isDb = customSecs.some(s => s.value === localSec.value)
      if (!isStd && !isDb) {
        customSecs.push(localSec)
      }
    })

    return [...stdWithTitles, ...customSecs]
  }

  const handleRenameSection = async () => {
    if (!qSection) return
    const newName = prompt('Rename section to:', qSection)
    if (!newName || !newName.trim() || newName.trim() === qSection) return
    
    const oldSectionName = qSection
    const newSectionName = newName.trim()
    
    const match = savedQuestions.find(q => 
      q.level === qLevel && 
      q.day_number === parseInt(qDay, 10) && 
      q.section === oldSectionName
    )
    
    if (match) {
      if (confirm(`Are you sure you want to rename "${oldSectionName}" to "${newSectionName}"? This will update the saved section name in the database.`)) {
        try {
          await adminApi.delete(`/admin/teacher-questions?level=${qLevel}&day_number=${qDay}&section=${encodeURIComponent(oldSectionName)}`)
          
          setLocalCustomSections(prev => prev.map(s => s.value === oldSectionName ? { value: newSectionName, label: newSectionName } : s))
          
          setSavedQuestions(prev => prev.map(q => 
            (q.level === qLevel && q.day_number === parseInt(qDay, 10) && q.section === oldSectionName) 
              ? { ...q, section: newSectionName } 
              : q
          ))
          
          setQSection(newSectionName)
          setFormTitle(newSectionName)
          toast.success('Section renamed! Click "Save Form" to save your edits.')
        } catch (err) {
          toast.error('Could not rename section in database.')
        }
      }
    } else {
      setLocalCustomSections(prev => prev.map(s => s.value === oldSectionName ? { value: newSectionName, label: newSectionName } : s))
      setQSection(newSectionName)
      setFormTitle(newSectionName)
      toast.success('Section renamed locally.')
    }
  }

  useEffect(() => {
    loadQuestions()
    setLocalCustomSections([])
  }, [qLevel, qDay])

  useEffect(() => {
    const secs = getActiveSections()
    if (secs.length > 0) {
      if (qSection && !secs.some(s => s.value === qSection)) {
        setQSection(secs[0].value)
      } else if (!qSection) {
        setQSection(secs[0].value)
      }
    } else {
      setQSection('')
    }
  }, [qLevel, qDay, savedQuestions, localCustomSections])

  useEffect(() => {
    if (!qLevel || !qDay || !qSection) return
    const match = savedQuestions.find(q => 
      q.level === qLevel && 
      q.day_number === parseInt(qDay, 10) && 
      q.section === qSection
    )
    const std = getTeacherSectionsForLevel(qLevel, qDay)
    const stdMatch = std.find(s => s.value === qSection)
    const defaultTitle = stdMatch ? stdMatch.label : qSection

    if (match) {
      setEditQId(match.id)
      setQFormatExample(match.format_example || '')
      try {
        const parsed = typeof match.question === 'string' ? JSON.parse(match.question) : match.question
        if (parsed && typeof parsed === 'object' && parsed.items) {
          let itemsToLoad = parsed.items;
          // Recover from double-encoded JSON corruption
          if (itemsToLoad.length === 1 && typeof itemsToLoad[0].questionText === 'string' && itemsToLoad[0].questionText.startsWith('{"title":')) {
            try {
              const recovered = JSON.parse(itemsToLoad[0].questionText);
              if (recovered && Array.isArray(recovered.items)) {
                itemsToLoad = recovered.items;
                if (recovered.title) parsed.title = recovered.title;
                if (recovered.description) parsed.description = recovered.description;
              }
            } catch(e) {}
          }
          const isDefault = parsed.title?.startsWith('Daily Challenge - Day') || parsed.title === 'Abacus Daily Challenge'
          setFormTitle(isDefault ? defaultTitle : (parsed.title || defaultTitle))
          setFormDescription(parsed.description || '')
          setFormItems(itemsToLoad || [])
        } else {
          const convertedItems = convertLegacyToFormItems(parsed || match.question, match.answer)
          setFormTitle(defaultTitle)
          setFormDescription('')
          setFormItems(convertedItems)
        }
      } catch (e) {
        setFormTitle(defaultTitle)
        setFormDescription('')
        setFormItems([{
          id: `q_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
          type: 'question',
          questionType: 'short_answer',
          questionText: match.question || '',
          correctAnswer: match.answer || '',
          image: '',
          options: []
        }])
      }
    } else {
      setEditQId(null)
      setQFormatExample('')
      setFormTitle(defaultTitle)
      setFormDescription('')
      setFormItems([{
        id: `q_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        type: 'question',
        questionType: 'short_answer',
        questionText: '',
        correctAnswer: '',
        image: '',
        options: []
      }])
    }
  }, [qLevel, qDay, qSection, savedQuestions])

  const addFormItem = (type, qType = 'short_answer') => {
    const newItem = {
      id: `item_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      type,
    }
    if (type === 'question') {
      newItem.questionType = qType
      newItem.questionText = ''
      newItem.correctAnswer = ''
      newItem.image = ''
      newItem.options = qType === 'multiple_choice' || qType === 'checkbox' 
        ? [{ id: `opt_${Date.now()}_0`, text: 'Option 1', image: '' }] 
        : []
    } else if (type === 'image_only') {
      newItem.image = ''
      newItem.description = ''
    } else if (type === 'section_header') {
      newItem.title = 'New Section'
      newItem.description = ''
    }
    setFormItems([...formItems, newItem])
  }

  const moveItem = (index, direction) => {
    const newItems = [...formItems]
    if (direction === 'up' && index > 0) {
      [newItems[index - 1], newItems[index]] = [newItems[index], newItems[index - 1]]
    } else if (direction === 'down' && index < newItems.length - 1) {
      [newItems[index + 1], newItems[index]] = [newItems[index], newItems[index + 1]]
    }
    setFormItems(newItems)
  }

  const deleteItem = (index) => {
    setFormItems(formItems.filter((_, i) => i !== index))
  }

  const duplicateItem = (index) => {
    const itemToCopy = formItems[index]
    const copied = JSON.parse(JSON.stringify(itemToCopy))
    copied.id = `item_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
    
    const newItems = [...formItems]
    newItems.splice(index + 1, 0, copied)
    setFormItems(newItems)
  }

  const getTeacherSectionsForLevel = (level, dayStr) => {
    const day = parseInt(dayStr, 10)
    if (level === 'l1' || level === 'beginner') {
      return [
        { value: 'abacus', label: '🧮 Abacus' },
        { value: 'bead_fun', label: day >= 51 ? '🧮 Bead Fun (Shared L1 & Beginner)' : '🧮 Bead Fun' },
        { value: 'activity', label: day >= 51 ? '⚡ Activity (Shared L1 & Beginner)' : '⚡ Activity' }
      ]
    }
    if (day === 0) {
      return [
        { value: 'power_exercise', label: '⚡ Power Exercise' }
      ]
    }
    if (day > 0 && day % 5 === 0) {
      return [
        { value: 'power_exercise', label: '⚡ Power Exercise' }
      ]
    }
    if (level === 'l4') return [
      { value: 'form_the_question', label: '✏ Form The Question' }
    ]
    if (level === 'l5') return [
      { value: 'cracking', label: '✏ Cracking' }
    ]
    if (level === 'l6') return [
      { value: 'bodmas', label: '🧮 Bodmas' }
    ]
    if (level === 'l8') return [
      { value: 'cracking', label: '✏ Cracking' }
    ]
    return []
  }

  return (
    <div className="animate-slide-up" style={{ maxWidth: '800px', margin: '0 auto', paddingBottom: '4rem' }}>
      <h1 style={{ fontSize: '1.6rem', marginBottom: '1.5rem' }}>Google Forms Clone Creator</h1>

      {/* Filter row */}
      <div className="card" style={{ marginBottom: '1.5rem', padding: '1.25rem', display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label className="form-label">Level</label>
          <select value={qLevel} onChange={e => setQLevel(e.target.value)} style={{ width: 150 }}>
            {LEVELS.map(l => (
              <option key={l} value={l}>{LEVEL_LABELS[l]}</option>
            ))}
          </select>
        </div>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label className="form-label">Day Number</label>
          <select value={qDay} onChange={e => setQDay(e.target.value)} style={{ width: 140 }}>
            <option value="0">Demo Day</option>
            {Array.from({ length: 100 }, (_, i) => i + 1).map(d => (
              <option key={d} value={String(d)}>Day {d}</option>
            ))}
          </select>
        </div>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label className="form-label" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            Section
            {qSection && !getTeacherSectionsForLevel(qLevel, qDay).some(s => s.value === qSection) && (
              <button 
                type="button"
                className="btn btn-ghost btn-sm" 
                onClick={handleRenameSection} 
                style={{ padding: '0 4px', fontSize: '0.75rem', height: 'auto', textDecoration: 'underline', color: 'var(--primary)', minHeight: 'unset' }}
              >
                ✏ Rename Section
              </button>
            )}
          </label>
          <select value={qSection} onChange={e => {
            if (e.target.value === '__new_section__') {
              const name = prompt('Enter the name for the new section:')
              if (name && name.trim()) {
                const cleanName = name.trim()
                if (cleanName) {
                  setLocalCustomSections(prev => [...prev, { value: cleanName, label: cleanName }])
                  setQSection(cleanName)
                  setFormTitle(cleanName)
                }
              }
            } else {
              setQSection(e.target.value)
            }
          }} style={{ width: 220 }}>
            {getActiveSections().map(sec => (
              <option key={sec.value} value={sec.value}>{sec.label}</option>
            ))}
            <option value="__new_section__">➕ Create New Section...</option>
          </select>
        </div>
        {parseInt(qDay, 10) >= 51 && (qLevel === 'l1' || qLevel === 'beginner') && (qSection === 'bead_fun' || qSection === 'activity') && (
          <div style={{ marginTop: '0.75rem', padding: '0.6rem 0.9rem', background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.3)', borderRadius: '8px', fontSize: '0.85rem', color: '#10b981', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span>🔗</span>
            <span><strong>Shared Section (Day 51+):</strong> Questions saved here in <em>{LEVEL_LABELS[qLevel] || qLevel}</em> will automatically be synchronized and visible to students in both <strong>Level 1</strong> and <strong>Beginner</strong>!</span>
          </div>
        )}
      </div>

      {/* Form Title & Description Card */}
      <div className="card" style={{ padding: '1.5rem', marginBottom: '1.5rem', background: 'var(--bg-card)', borderTop: '8px solid var(--primary)', borderRadius: '8px', boxShadow: 'var(--shadow-sm)' }}>
        <div className="form-group" style={{ marginBottom: '1rem' }}>
          <label className="form-label" style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Section Title (Renames section displayed to student)</label>
          <input 
            type="text" 
            className="input-premium"
            value={formTitle}
            onChange={e => setFormTitle(e.target.value)}
            placeholder="e.g. Bead Fun"
            style={{ width: '100%', fontSize: '1.4rem', fontWeight: 'bold', padding: '0.5rem 0.75rem' }}
          />
        </div>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label className="form-label" style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Section Instructions / Description</label>
          <textarea 
            rows={2}
            className="input-premium"
            value={formDescription}
            onChange={e => setFormDescription(e.target.value)}
            placeholder="Enter description..."
            style={{ width: '100%', fontSize: '0.95rem', padding: '0.5rem 0.75rem', resize: 'vertical' }}
          />
        </div>
      </div>

      {/* Format instruction (legacy support) */}
      <div className="card" style={{ padding: '1rem', marginBottom: '1.5rem', background: 'var(--bg-card)', display: 'flex', gap: '1rem', alignItems: 'center' }}>
        <div className="form-group" style={{ marginBottom: 0, flex: 1 }}>
          <label className="form-label" style={{ marginBottom: '0.2rem', display: 'block', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Format Example / Extra Instructions (Optional)</label>
          <textarea
            placeholder="e.g. 'Enter integer' or instructions (allows multi-line)"
            value={qFormatExample}
            rows={3}
            onChange={e => setQFormatExample(e.target.value)}
            style={{ width: '100%', padding: '0.5rem', borderRadius: '4px', border: '1px solid var(--border)', background: 'var(--bg-elevated)', color: 'var(--text-primary)', resize: 'vertical' }}
          />
        </div>
      </div>

      {/* Items List */}
      {formItems.map((item, idx) => (
        <div key={item.id} className="card animate-fade-in" style={{
          padding: '1.5rem',
          marginBottom: '1.5rem',
          borderRadius: '8px',
          background: 'var(--bg-card)',
          boxShadow: 'var(--shadow-sm)',
          borderLeft: '5px solid transparent',
          position: 'relative',
        }}
        onMouseEnter={e => e.currentTarget.style.borderLeft = '5px solid #673ab7'}
        onMouseLeave={e => e.currentTarget.style.borderLeft = '5px solid transparent'}
        >
          
          {/* Reorder and Delete controls header */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: '0.5rem' }}>
            <div style={{ display: 'flex', gap: '0.25rem', alignItems: 'center' }}>
              <button type="button" className="btn btn-ghost btn-sm" disabled={idx === 0} onClick={() => moveItem(idx, 'up')}>▲ Up</button>
              <button type="button" className="btn btn-ghost btn-sm" disabled={idx === formItems.length - 1} onClick={() => moveItem(idx, 'down')}>▼ Down</button>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginLeft: '0.5rem' }}>Item {idx + 1}</span>
            </div>

            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
              <select
                value={item.type}
                onChange={e => {
                  const newItems = [...formItems]
                  const newType = e.target.value
                  newItems[idx].type = newType
                  if (newType === 'question') {
                    newItems[idx].questionType = 'short_answer'
                    newItems[idx].questionText = newItems[idx].questionText || ''
                    newItems[idx].correctAnswer = ''
                    newItems[idx].options = []
                  } else if (newType === 'image_only') {
                    newItems[idx].description = ''
                  } else if (newType === 'section_header') {
                    newItems[idx].title = 'Section Title'
                    newItems[idx].description = ''
                  }
                  setFormItems(newItems)
                }}
                style={{ padding: '0.3rem 0.5rem', fontSize: '0.85rem', borderRadius: '4px', border: '1px solid var(--border)', background: 'var(--bg-elevated)', color: 'var(--text-primary)' }}
              >
                <option value="question">❓ Question Field</option>
                <option value="image_only">🖼️ Image Block Only</option>
                <option value="section_header">🔖 Section Title/Break</option>
              </select>

              <button type="button" className="btn btn-ghost btn-sm" style={{ color: 'var(--text-muted)' }} onClick={() => duplicateItem(idx)}>📋 Duplicate</button>
              <button type="button" className="btn btn-ghost btn-sm" style={{ color: '#ef4444' }} onClick={() => deleteItem(idx)}>🗑️ Delete</button>
            </div>
          </div>

          {/* Render based on item type */}
          {item.type === 'section_header' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <input
                type="text"
                placeholder="Section Title (e.g. Section 1: Mentals)"
                value={item.title || ''}
                onChange={e => {
                  const newItems = [...formItems]
                  newItems[idx].title = e.target.value
                  setFormItems(newItems)
                }}
                style={{ width: '100%', fontSize: '1.25rem', fontWeight: 600, padding: '0.5rem', border: '1px solid var(--border)', borderRadius: '4px', background: 'var(--bg-elevated)', color: 'var(--text-primary)' }}
              />
              <textarea
                rows={2}
                placeholder="Section Description / Instructions (Optional)"
                value={item.description || ''}
                onChange={e => {
                  const newItems = [...formItems]
                  newItems[idx].description = e.target.value
                  setFormItems(newItems)
                }}
                style={{ width: '100%', padding: '0.5rem', border: '1px solid var(--border)', borderRadius: '4px', background: 'var(--bg-elevated)', color: 'var(--text-primary)', resize: 'vertical' }}
              />
            </div>
          )}

          {item.type === 'image_only' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {/* Image upload area */}
              <div 
                onPaste={e => {
                  const itemsList = e.clipboardData.items;
                  for (let i = 0; i < itemsList.length; i++) {
                    if (itemsList[i].type.indexOf("image") !== -1) {
                      const blob = itemsList[i].getAsFile();
                      const reader = new FileReader();
                      reader.onloadend = () => {
                        const newItems = [...formItems]
                        newItems[idx].image = reader.result
                        setFormItems(newItems)
                      };
                      reader.readAsDataURL(blob);
                    }
                  }
                }}
                style={{
                  border: '2px dashed var(--border)',
                  borderRadius: '6px',
                  padding: '1.5rem',
                  textAlign: 'center',
                  background: 'rgba(255, 255, 255, 0.01)',
                  color: 'var(--text-secondary)',
                  cursor: 'pointer'
                }}
              >
                <input 
                  type="file" 
                  accept="image/*"
                  onChange={e => {
                    const file = e.target.files[0];
                    if (file) {
                      const reader = new FileReader();
                      reader.onloadend = () => {
                        const newItems = [...formItems]
                        newItems[idx].image = reader.result
                        setFormItems(newItems)
                      };
                      reader.readAsDataURL(file);
                    }
                  }}
                  style={{ display: 'block', margin: '0 auto 0.5rem' }}
                />
                Or paste image here (Ctrl+V)
              </div>
              
              {item.image && (
                <div style={{ marginTop: '0.5rem', position: 'relative', textAlign: 'center' }}>
                  <img 
                    src={item.image} 
                    alt="Preview" 
                    style={{ maxWidth: '100%', maxHeight: '250px', borderRadius: '4px', border: '1px solid var(--border)' }} 
                  />
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ position: 'absolute', top: 5, right: 5, background: 'rgba(0,0,0,0.6)', color: '#fff', borderRadius: '50%', width: 24, height: 24, padding: 0 }}
                    onClick={() => {
                      const newItems = [...formItems]
                      newItems[idx].image = ''
                      setFormItems(newItems)
                    }}
                  >
                    ✕
                  </button>
                </div>
              )}
              
              <input
                type="text"
                placeholder="Image Description / Caption (e.g. Figure A)"
                value={item.description || ''}
                onChange={e => {
                  const newItems = [...formItems]
                  newItems[idx].description = e.target.value
                  setFormItems(newItems)
                }}
                style={{ width: '100%', padding: '0.5rem', border: '1px solid var(--border)', borderRadius: '4px', background: 'var(--bg-elevated)', color: 'var(--text-primary)' }}
              />
            </div>
          )}

          {item.type === 'question' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              
              {/* Question input + Question Type Selector */}
              <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                <textarea
                  rows={2}
                  placeholder="Question Title (e.g. What is 2 + 2?)"
                  value={item.questionText || ''}
                  onChange={e => {
                    const newItems = [...formItems]
                    newItems[idx].questionText = e.target.value
                    setFormItems(newItems)
                  }}
                  style={{ flex: 1, minWidth: '200px', fontSize: '1.1rem', padding: '0.5rem', border: '1px solid var(--border)', borderRadius: '4px', background: 'var(--bg-elevated)', color: 'var(--text-primary)', resize: 'vertical' }}
                />
                <select
                  value={item.questionType}
                  onChange={e => {
                    const newItems = [...formItems]
                    const newQType = e.target.value
                    newItems[idx].questionType = newQType
                    newItems[idx].correctAnswer = newQType === 'checkbox' ? [] : ''
                    newItems[idx].options = newQType === 'multiple_choice' || newQType === 'checkbox'
                      ? [{ id: `opt_${Date.now()}_0`, text: 'Option 1', image: '' }]
                      : []
                    setFormItems(newItems)
                  }}
                  style={{ padding: '0.5rem', borderRadius: '4px', border: '1px solid var(--border)', background: 'var(--bg-elevated)', color: 'var(--text-primary)' }}
                >
                  <option value="short_answer">✏️ Short Answer</option>
                  <option value="paragraph">📑 Paragraph Text</option>
                  <option value="multiple_choice">🔘 Multiple Choice</option>
                  <option value="checkbox">☑️ Checkboxes</option>
                </select>
              </div>

              {/* Question image attachment */}
              <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
                <input
                  type="file"
                  accept="image/*"
                  id={`q_img_file_${item.id}`}
                  style={{ display: 'none' }}
                  onChange={e => {
                    const file = e.target.files[0]
                    if (file) {
                      const reader = new FileReader()
                      reader.onloadend = () => {
                        const newItems = [...formItems]
                        newItems[idx].image = reader.result
                        setFormItems(newItems)
                      }
                      reader.readAsDataURL(file)
                    }
                  }}
                />
                <label
                  htmlFor={`q_img_file_${item.id}`}
                  style={{ cursor: 'pointer', padding: '4px 10px', background: 'rgba(255,255,255,0.05)', border: '1px solid var(--border)', borderRadius: '4px', fontSize: '0.85rem' }}
                >
                  🖼️ Attach Image to Question
                </label>
                {item.image && (
                  <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                    <img src={item.image} alt="Question" style={{ maxHeight: '40px', borderRadius: '4px' }} />
                    <button
                      type="button"
                      style={{ position: 'absolute', top: -5, right: -5, background: '#ef4444', color: '#fff', border: 'none', borderRadius: '50%', width: 16, height: 16, fontSize: '9px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                      onClick={() => {
                        const newItems = [...formItems]
                        newItems[idx].image = ''
                        setFormItems(newItems)
                      }}
                    >
                      ✕
                    </button>
                  </div>
                )}
              </div>

              {/* Question Choices or Answer Fields */}
              {(item.questionType === 'multiple_choice' || item.questionType === 'checkbox') ? (
                <div style={{ padding: '0.5rem', background: 'rgba(255,255,255,0.02)', borderRadius: '6px' }}>
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '0.5rem', display: 'block' }}>
                    Choices (Select correct option(s) or leave all unchecked for manual review):
                  </span>
                  
                  {item.options.map((opt, oIdx) => (
                    <div key={opt.id} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem', flexWrap: 'wrap' }}>
                      {item.questionType === 'multiple_choice' ? (
                        <input
                          type="radio"
                          name={`correct_${item.id}`}
                          checked={item.correctAnswer === opt.id}
                          onChange={() => {
                            const newItems = [...formItems]
                            newItems[idx].correctAnswer = opt.id
                            setFormItems(newItems)
                          }}
                        />
                      ) : (
                        <input
                          type="checkbox"
                          checked={Array.isArray(item.correctAnswer) && item.correctAnswer.includes(opt.id)}
                          onChange={(e) => {
                            const newItems = [...formItems]
                            let curr = Array.isArray(item.correctAnswer) ? [...item.correctAnswer] : []
                            if (e.target.checked) {
                              curr.push(opt.id)
                            } else {
                              curr = curr.filter(id => id !== opt.id)
                            }
                            newItems[idx].correctAnswer = curr
                            setFormItems(newItems)
                          }}
                        />
                      )}
                      
                      <input
                        type="text"
                        placeholder={`Option ${oIdx + 1}`}
                        value={opt.text}
                        onChange={e => {
                          const newItems = [...formItems]
                          newItems[idx].options[oIdx].text = e.target.value
                          setFormItems(newItems)
                        }}
                        style={{ flex: 1, minWidth: '150px', padding: '0.4rem', border: '1px solid var(--border)', borderRadius: '4px', background: 'var(--bg-elevated)', color: 'var(--text-primary)' }}
                      />
                      
                      <input
                        type="file"
                        accept="image/*"
                        id={`opt_file_${item.id}_${opt.id}`}
                        style={{ display: 'none' }}
                        onChange={e => {
                          const file = e.target.files[0]
                          if (file) {
                            const reader = new FileReader()
                            reader.onloadend = () => {
                              const newItems = [...formItems]
                              newItems[idx].options[oIdx].image = reader.result
                              setFormItems(newItems)
                            }
                            reader.readAsDataURL(file)
                          }
                        }}
                      />
                      <label
                        htmlFor={`opt_file_${item.id}_${opt.id}`}
                        style={{ cursor: 'pointer', padding: '4px 8px', background: 'rgba(255,255,255,0.05)', border: '1px solid var(--border)', borderRadius: '4px', fontSize: '0.8rem' }}
                      >
                        🖼️ Add Image
                      </label>

                      {opt.image && (
                        <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                          <img src={opt.image} alt="Option" style={{ maxHeight: '30px', maxWidth: '50px', borderRadius: '4px' }} />
                          <button
                            type="button"
                            style={{ position: 'absolute', top: -5, right: -5, background: '#ef4444', color: '#fff', border: 'none', borderRadius: '50%', width: 14, height: 14, fontSize: '8px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                            onClick={() => {
                              const newItems = [...formItems]
                              newItems[idx].options[oIdx].image = ''
                              setFormItems(newItems)
                            }}
                          >
                            ✕
                          </button>
                        </div>
                      )}

                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ color: '#ef4444', padding: '0.2rem' }}
                        onClick={() => {
                          const newItems = [...formItems]
                          newItems[idx].options = newItems[idx].options.filter((_, oi) => oi !== oIdx)
                          setFormItems(newItems)
                        }}
                      >
                        ✕
                      </button>
                    </div>
                  ))}

                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ color: 'var(--primary-light)', marginTop: '0.25rem' }}
                    onClick={() => {
                      const newItems = [...formItems]
                      newItems[idx].options.push({
                        id: `opt_${Date.now()}_${item.options.length}`,
                        text: `Option ${item.options.length + 1}`,
                        image: ''
                      })
                      setFormItems(newItems)
                    }}
                  >
                    ➕ Add Choice Option
                  </button>
                </div>
              ) : (
                <div style={{ padding: '0.5rem', background: 'rgba(255,255,255,0.02)', borderRadius: '6px' }}>
                  <label className="form-label" style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    Correct Answer (Leave blank for manual grading by teacher):
                  </label>
                  {item.questionType === 'paragraph' ? (
                    <textarea
                      rows={2}
                      placeholder="Correct answer text..."
                      value={item.correctAnswer || ''}
                      onChange={e => {
                        const newItems = [...formItems]
                        newItems[idx].correctAnswer = e.target.value
                        setFormItems(newItems)
                      }}
                      style={{ width: '100%', padding: '0.5rem', borderRadius: '4px', border: '1px solid var(--border)', background: 'var(--bg-elevated)', color: 'var(--text-primary)', resize: 'vertical' }}
                    />
                  ) : isMultiLineRequired(qLevel, qDay) ? (
                    <textarea
                      rows={2}
                      placeholder="Correct answer value..."
                      value={item.correctAnswer || ''}
                      onChange={e => {
                        const newItems = [...formItems]
                        newItems[idx].correctAnswer = e.target.value
                        setFormItems(newItems)
                      }}
                      style={{ width: '100%', padding: '0.5rem', borderRadius: '4px', border: '1px solid var(--border)', background: 'var(--bg-elevated)', color: 'var(--text-primary)', resize: 'vertical' }}
                    />
                  ) : (
                    <input
                      type="text"
                      placeholder="Correct answer value..."
                      value={item.correctAnswer || ''}
                      onChange={e => {
                        const newItems = [...formItems]
                        newItems[idx].correctAnswer = e.target.value
                        setFormItems(newItems)
                      }}
                      style={{ width: '100%', padding: '0.5rem', borderRadius: '4px', border: '1px solid var(--border)', background: 'var(--bg-elevated)', color: 'var(--text-primary)' }}
                    />
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      ))}

      {/* Creator floating/bottom menu card */}
      <div className="card" style={{
        padding: '1.25rem',
        marginBottom: '2rem',
        borderRadius: '8px',
        background: 'var(--bg-card)',
        border: '1px solid rgba(103, 58, 183, 0.3)',
        display: 'flex',
        gap: '0.75rem',
        justifyContent: 'center',
        flexWrap: 'wrap'
      }}>
        <button type="button" className="btn btn-primary btn-sm" style={{ background: '#673ab7' }} onClick={() => addFormItem('question', 'short_answer')}>➕ Add Text Question</button>
        <button type="button" className="btn btn-primary btn-sm" style={{ background: '#512da8' }} onClick={() => addFormItem('question', 'multiple_choice')}>➕ Add Choice Question</button>
        <button type="button" className="btn btn-primary btn-sm" style={{ background: '#00b4d8' }} onClick={() => addFormItem('image_only')}>➕ Add Image Block</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => addFormItem('section_header')}>🔖 Add Section Break</button>
        <label className="btn btn-ghost btn-sm" style={{ cursor: 'pointer', margin: 0, display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
          <span>📁 Import Excel</span>
          <input type="file" accept=".xlsx,.csv" style={{ display: 'none' }} onChange={handleExcelImport} />
        </label>
      </div>

      {/* Action Save button */}
      <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end', marginBottom: '4rem' }}>
        {editQId && (
          <button type="button" className="btn btn-ghost" onClick={() => {
            setEditQId(null)
            setQFormatExample('')
            setFormTitle(`Daily Challenge - Day ${qDay}`)
            setFormDescription('')
            setFormItems([])
          }}>Clear / Reset</button>
        )}
        
        <button
          type="button"
          className="btn btn-admin"
          style={{ minWidth: '150px', background: '#673ab7', borderColor: '#512da8', color: '#fff' }}
          disabled={qSaving}
          onClick={(e) => {
            e.preventDefault()
            if (!qLevel || !qDay || !qSection) {
              return toast.error('Please select level, day and section first.')
            }

            const formPayload = {
              title: formTitle,
              description: formDescription,
              items: formItems
            }

            const questionStr = JSON.stringify(formPayload)

            const answersList = []
            formItems.forEach(item => {
              if (item.type === 'question') {
                if (item.questionType === 'checkbox') {
                  answersList.push(JSON.stringify(item.correctAnswer || []))
                } else {
                  answersList.push(String(item.correctAnswer || ''))
                }
              }
            })

            const answerStr = JSON.stringify(answersList)

            setQSaving(true)
            adminApi.post('/admin/teacher-questions', {
              id: editQId,
              level: qLevel,
              day_number: parseInt(qDay, 10),
              section: qSection,
              question: questionStr,
              answer: answerStr,
              format_example: qFormatExample
            })
              .then((res) => {
                toast.success('Form saved successfully!')
                if (res.data && res.data.id) {
                  setEditQId(res.data.id)
                }
                loadQuestions()
              })
              .catch(() => toast.error('Failed to save form.'))
              .finally(() => setQSaving(false))
          }}
        >
          {qSaving ? <><div className="spinner spinner-sm" /> Saving...</> : '💾 Save Google Form'}
        </button>
      </div>

      {/* Saved questions list */}
      <div className="card animate-fade-in" style={{ padding: '1.5rem', marginTop: '2rem' }}>
        <h3 style={{ marginBottom: '1.25rem', fontSize: '1.2rem', color: 'var(--text-primary)' }}>
          Saved Questions {qLevel && `(${LEVEL_LABELS[qLevel]})`}
        </h3>
        {loadingQ ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '2rem' }}>
            <div className="spinner" />
          </div>
        ) : savedQuestions.length === 0 ? (
          <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '2rem' }}>
            No saved questions for this level yet.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            {savedQuestions.map(q => (
              <div key={q.id} style={{
                padding: '1.25rem',
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border)',
                borderRadius: '8px',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.5rem',
                position: 'relative'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                    <span className="badge badge-info" style={{ background: 'var(--primary)', color: '#fff', padding: '0.2rem 0.5rem' }}>
                      {q.day_number === 0 ? 'Demo Day' : `Day ${q.day_number}`}
                    </span>
                    <span className="badge badge-muted" style={{ padding: '0.2rem 0.5rem', textTransform: 'capitalize' }}>
                      {q.section}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <button className="btn btn-primary btn-sm" onClick={() => {
                      setEditQId(q.id);
                      setQLevel(q.level);
                      setQDay(String(q.day_number));
                      setQSection(q.section);
                      setQFormatExample(q.format_example || '');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}>
                      Edit Question
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPreviewingSection(q)}>
                      👁 Student Preview
                    </button>
                  </div>
                </div>
                
                {q.format_example && (
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.2rem', whiteSpace: 'pre-wrap' }}>
                    💡 <em>Format Instruction: {q.format_example}</em>
                  </div>
                )}

                <FormPreview questionJson={q.question} />
              </div>
            ))}
          </div>
        )}
      </div>
      {previewingSection && (
        <StudentPreviewModal 
          sectionData={previewingSection} 
          onClose={() => setPreviewingSection(null)} 
        />
      )}
    </div>
  )
}

const StudentPreviewModal = ({ sectionData, onClose }) => {
  const [currentIndex, setCurrentIndex] = useState(0)
  const [zoomedImage, setZoomedImage] = useState(null)
  
  if (!sectionData) return null
  
  let title = sectionData.section
  let items = []
  try {
    const parsed = typeof sectionData.question === 'string' ? JSON.parse(sectionData.question) : sectionData.question
    if (parsed) {
      if (parsed.title) title = parsed.title
      if (Array.isArray(parsed.items)) {
        items = parsed.items
      } else if (Array.isArray(parsed)) {
        items = parsed
      }
    }
  } catch(e) {}

  // Process items into student questions (questions and image_only blocks)
  const questions = []
  items.forEach(item => {
    if (item.type === 'question') {
      questions.push({
        id: item.id,
        virtualType: 'teacher_custom',
        questionType: item.questionType,
        questionText: item.questionText,
        image: item.image,
        options: item.options || [],
        correctAnswer: item.correctAnswer,
      })
    } else if (item.type === 'image_only') {
      questions.push({
        id: item.id,
        virtualType: 'image_only',
        questionText: item.description || '',
        image: item.image,
        options: [],
        correctAnswer: null,
      })
    }
  })

  const currentQ = questions[currentIndex]

  return (
    <div style={{
      position: 'fixed',
      top: 0, left: 0, width: '100vw', height: '100vh',
      background: 'rgba(10, 13, 20, 0.95)',
      zIndex: 9999,
      display: 'flex', flexDirection: 'column',
      color: 'var(--text-primary)',
      fontFamily: 'var(--font-sans)',
      overflowY: 'auto'
    }}>
      {/* Header */}
      <div style={{
        background: 'rgba(255,255,255,0.02)',
        borderBottom: '1px solid var(--border)',
        padding: '1rem 2rem',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between'
      }}>
        <div>
          <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            Student View Preview
          </span>
          <h3 style={{ margin: 0, fontSize: '1.25rem', color: 'var(--primary)' }}>
            {title} ({sectionData.level.toUpperCase()} • Day {sectionData.day_number})
          </h3>
        </div>
        <button 
          type="button"
          className="btn btn-ghost" 
          onClick={onClose}
          style={{ padding: '0.5rem 1rem' }}
        >
          ✕ Close Preview
        </button>
      </div>

      {/* Main content area */}
      <div style={{
        flex: 1,
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        padding: '2rem 1.5rem',
      }}>
        {questions.length === 0 ? (
          <div className="card" style={{ padding: '2rem', textAlign: 'center', maxWidth: 450 }}>
            <p style={{ color: 'var(--text-muted)' }}>This section has no questions to preview.</p>
          </div>
        ) : (
          <div style={{ width: '100%', maxWidth: 600, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            
            {/* Format Instructions Banner */}
            {sectionData.format_example && (
              <div style={{ 
                background: 'rgba(163, 123, 168, 0.1)', border: '1px solid rgba(163, 123, 168, 0.3)',
                color: '#c084fc', padding: '0.5rem 1rem', borderRadius: '8px', 
                fontSize: '0.9rem', marginBottom: '1.5rem', width: '100%', textAlign: 'center',
                whiteSpace: 'pre-wrap'
              }}>
                Format instruction: {sectionData.format_example}
              </div>
            )}

            {/* Question Card */}
            <div className="card" style={{ padding: '2rem', width: '100%', background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '1rem', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: '0.5rem' }}>
                <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                  Question {currentIndex + 1} of {questions.length}
                </span>
                <span className="badge badge-info" style={{ fontSize: '0.75rem', textTransform: 'capitalize' }}>
                  {currentQ.virtualType === 'image_only' ? 'Image Block' : currentQ.questionType.replace('_', ' ')}
                </span>
              </div>

              {/* Image Block */}
              {currentQ.image && (
                <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
                  <img 
                    src={currentQ.image} 
                    alt="Question visual" 
                    onClick={() => setZoomedImage(currentQ.image)}
                    style={{ 
                      maxWidth: '100%', 
                      maxHeight: '400px', 
                      borderRadius: '8px', 
                      border: '1px solid var(--border)',
                      cursor: 'zoom-in'
                    }} 
                  />
                </div>
              )}

              {/* Question Text */}
              {currentQ.questionText && (
                <div style={{ 
                  fontSize: '1.15rem', 
                  fontWeight: 500, 
                  lineHeight: 1.6, 
                  marginBottom: '1.5rem',
                  whiteSpace: 'pre-wrap',
                  color: 'var(--text-primary)'
                }}>
                  {currentQ.questionText}
                </div>
              )}

              {/* Simulated Inputs */}
              {currentQ.virtualType === 'image_only' ? (
                <div style={{ color: 'var(--text-muted)', fontSize: '0.9rem', fontStyle: 'italic', textAlign: 'center', padding: '1rem', background: 'rgba(255,255,255,0.01)', borderRadius: '6px' }}>
                  ℹ️ This is an informational block with no answer required.
                </div>
              ) : (
                <div>
                  {/* Short Answer / Paragraph */}
                  {(currentQ.questionType === 'short_answer' || currentQ.questionType === 'paragraph') && (
                    <textarea 
                      placeholder="Student answer field..."
                      rows={currentQ.questionType === 'paragraph' ? 3 : 1}
                      disabled
                      style={{ 
                        width: '100%', 
                        padding: '0.75rem', 
                        borderRadius: '6px', 
                        border: '1px solid var(--border)', 
                        background: 'rgba(255,255,255,0.01)', 
                        color: 'var(--text-primary)',
                        resize: 'none'
                      }}
                    />
                  )}

                  {/* Multiple Choice */}
                  {currentQ.questionType === 'multiple_choice' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                      {currentQ.options.map(opt => (
                        <div key={opt.id} style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.75rem',
                          padding: '0.3rem 0',
                        }}>
                          <input
                            type="radio"
                            disabled
                            style={{ accentColor: 'var(--primary)', transform: 'scale(1.25)' }}
                          />
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                            <span style={{ fontSize: '1.05rem', color: 'var(--text-primary)' }}>{opt.text}</span>
                            {opt.image && (
                              <img src={opt.image} alt={opt.text} style={{ maxHeight: '60px', borderRadius: '4px' }} />
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Checkbox */}
                  {currentQ.questionType === 'checkbox' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                      {currentQ.options.map(opt => (
                        <div key={opt.id} style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: '0.75rem',
                          padding: '0.6rem 1rem',
                          background: 'rgba(255,255,255,0.02)',
                          border: '1px solid var(--border)',
                          borderRadius: '8px',
                        }}>
                          <input
                            type="checkbox"
                            disabled
                            style={{ accentColor: 'var(--primary)', marginTop: '0.25rem' }}
                          />
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                            <span style={{ fontSize: '0.95rem' }}>{opt.text}</span>
                            {opt.image && (
                              <img src={opt.image} alt={opt.text} style={{ maxHeight: '60px', borderRadius: '4px' }} />
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Correct Answer Info */}
                  <div style={{ 
                    marginTop: '1.5rem', 
                    padding: '0.75rem 1rem', 
                    background: 'rgba(0, 180, 216, 0.08)', 
                    borderLeft: '4px solid #00b4d8',
                    borderRadius: '4px',
                    fontSize: '0.85rem'
                  }}>
                    🔑 <strong>Correct Answer:</strong> {(() => {
                      if (currentQ.questionType === 'checkbox') {
                        try {
                          const parsed = JSON.parse(currentQ.correctAnswer)
                          if (Array.isArray(parsed)) return parsed.join(', ')
                        } catch(e) {}
                      }
                      if (currentQ.questionType === 'multiple_choice') {
                        const opt = currentQ.options.find(o => o.id === currentQ.correctAnswer)
                        if (opt) return opt.text
                      }
                      return String(currentQ.correctAnswer || '(None / Manual Review)')
                    })()}
                  </div>

                </div>
              )}

            </div>

            {/* Navigation buttons */}
            <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', marginTop: '1.5rem' }}>
              <button 
                type="button"
                className="btn btn-ghost" 
                disabled={currentIndex === 0} 
                onClick={() => setCurrentIndex(prev => prev - 1)}
              >
                ← Previous
              </button>
              <button 
                type="button"
                className="btn btn-primary" 
                disabled={currentIndex === questions.length - 1} 
                onClick={() => setCurrentIndex(prev => prev + 1)}
                style={{ background: 'var(--primary)', color: '#fff' }}
              >
                Next →
              </button>
            </div>

          </div>
        )}
      </div>

      {/* Zoom lightbox */}
      {zoomedImage && (
        <div 
          onClick={() => setZoomedImage(null)}
          style={{
            position: 'fixed',
            top: 0, left: 0, width: '100vw', height: '100vh',
            background: 'rgba(0,0,0,0.9)',
            zIndex: 10000,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            cursor: 'zoom-out'
          }}
        >
          <img src={zoomedImage} alt="Zoomed Visual" style={{ maxWidth: '95%', maxHeight: '95%', objectFit: 'contain' }} />
        </div>
      )}
    </div>
  )
}

/* ──────────────────────────────────────────────────────────────────────────────
   PERFORMANCE TAB
────────────────────────────────────────────────────────────────────────────── */
function PerformanceTab() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const navigate = useNavigate()

  useEffect(() => {
    adminApi.get('/admin/performance').then(r => { setData(r.data); setLoading(false) }).catch(requestError => { setError(requestError.response?.data?.message || 'Legacy performance data is currently unavailable.'); setLoading(false) })
  }, [])

  if (loading) return <div style={{ display: 'flex', justifyContent: 'center', padding: '3rem' }}><div className="spinner" /></div>
  if (!data) return <div className="animate-slide-up"><h1 style={{ fontSize: '1.6rem', marginBottom: '1rem' }}>Performance Analytics</h1><section className="card" style={{ padding: 20 }}><h2>LMS course performance</h2><p>Use the course-first LMS performance dashboard for assignments, lesson completion, assessment participation, released results, and pending grading.</p><button className="btn" onClick={() => navigate('/admin/lms/courses')}>Open LMS courses</button></section><section className="card" style={{ padding: 20, marginTop: 16 }}><h2>Legacy challenge performance</h2><p className="error-message">{error}</p><p>The legacy endpoint returned no data, so this page no longer fails silently. Legacy records and question workflows remain unchanged.</p></section></div>

  return (
    <div className="animate-slide-up">
      <h1 style={{ fontSize: '1.6rem', marginBottom: '1.5rem' }}>Performance Analytics</h1>

      {/* XP Leaderboard */}
      <div className="card" style={{ marginBottom: '1.5rem' }}>
        <h3 style={{ marginBottom: '1rem' }}>⚡ All-Time XP Leaderboard (Top 20)</h3>
        <div style={{ overflowX: 'auto' }}>
          <table className="data-table">
            <thead><tr><th>Rank</th><th>Name</th><th>Level</th><th>XP</th><th>Streak</th></tr></thead>
            <tbody>
              {(data.xpLeaderboard || []).map((s, i) => (
                <tr key={s.id}>
                  <td>
                    <span style={{ fontWeight: 700, color: i === 0 ? 'var(--accent-gold)' : i === 1 ? '#b0bec5' : i === 2 ? '#cd7f32' : 'var(--text-muted)' }}>
                      {i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i+1}`}
                    </span>
                  </td>
                  <td style={{ fontWeight: 600 }}>{s.name}</td>
                  <td><span className="badge badge-info">{LEVEL_LABELS[s.level] || s.level}</span></td>
                  <td><span style={{ color: 'var(--accent-gold)' }}>⚡ {s.xp_total}</span></td>
                  <td><span style={{ color: 'var(--warning)' }}>🔥 {s.streak}</span></td>
                </tr>
              ))}
              {(!data.xpLeaderboard?.length) && <tr><td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '2rem' }}>No data yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {/* Level comparison */}
      <div className="card">
        <h3 style={{ marginBottom: '1rem' }}>Level-by-Level Comparison</h3>
        <div style={{ overflowX: 'auto' }}>
          <table className="data-table">
            <thead><tr><th>Level</th><th>Avg Accuracy</th><th>Avg Time (s)</th></tr></thead>
            <tbody>
              {(data.levelComparison || []).map(row => (
                <tr key={row.level}>
                  <td><span className="badge badge-info">{LEVEL_LABELS[row.level] || row.level}</span></td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                      <div style={{ flex: 1, height: 8, background: 'var(--border)', borderRadius: 4, maxWidth: 120 }}>
                        <div style={{ height: '100%', width: `${Math.min(100, row.avg_accuracy || 0)}%`, background: 'linear-gradient(90deg, var(--primary), var(--accent-teal))', borderRadius: 4 }} />
                      </div>
                      <span style={{ fontWeight: 600 }}>{parseFloat(row.avg_accuracy || 0).toFixed(1)}%</span>
                    </div>
                  </td>
                  <td style={{ fontFamily: 'var(--font-mono)' }}>{parseFloat(row.avg_time || 0).toFixed(0)}s</td>
                </tr>
              ))}
              {(!data.levelComparison?.length) && <tr><td colSpan={3} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '2rem' }}>No performance data yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

function SubmissionManagementTab() {
  const [mode, setMode] = useState('lms')
  const [courses, setCourses] = useState([])
  const [loading, setLoading] = useState(true)
  useEffect(() => { adminApi.get('/lms/teacher/courses').then(response => setCourses(response.data)).catch(() => toast.error('Could not load LMS submission courses.')).finally(() => setLoading(false)) }, [])
  return <div className="animate-slide-up"><header style={{ marginBottom: 18 }}><h1 style={{ fontSize: '1.6rem', marginBottom: 4 }}>Submission management</h1><p style={{ color: 'var(--text-secondary)' }}>Legacy challenge answers and LMS assessment attempts use different records and stay separate.</p></header><div style={{ display: 'flex', gap: 8, marginBottom: 18 }}><button className={`btn ${mode === 'lms' ? '' : 'btn-ghost'}`} onClick={() => setMode('lms')}>LMS assessment submissions</button><button className={`btn ${mode === 'legacy' ? '' : 'btn-ghost'}`} onClick={() => setMode('legacy')}>Legacy challenge submissions</button></div>{mode === 'legacy' ? <StudentAnswersTab apiInstance={adminApi} isTeacherPortal={false} /> : loading ? <p>Loading LMS courses…</p> : <><section className="card" style={{ padding: 18 }}><h2>LMS assessment submissions</h2><p>Select a course to filter assessment attempts, review an attempt, grade descriptive answers, and release results using existing protected workflows.</p></section><div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(230px,1fr))', gap: 14, marginTop: 16 }}>{courses.map(course => <article className="card" style={{ padding: 18 }} key={course.id}><span className="badge badge-info">Level {course.level_number}</span><h2 style={{ fontSize: '1.1rem', marginTop: 10 }}>{course.title}</h2><p>{course.published_assessments} published assessments · {course.pending_evaluations} pending grading</p><button className="btn" onClick={() => window.location.assign(`/admin/lms/courses/${course.id}/submissions`)}>View submissions</button></article>)}</div>{!courses.length && <p>No LMS courses are available. Verify LMS migrations and your administrator session.</p>}</>}</div>
}

/* ──────────────────────────────────────────────────────────────────────────────
   MAIN ADMIN DASHBOARD
────────────────────────────────────────────────────────────────────────────── */
export default function AdminDashboard() {
  const navigate = useNavigate()
  const [tab, setTab] = useState('overview')
  const [sidebarOpen, setSidebarOpen] = useState(true)

  useEffect(() => {
    const token = localStorage.getItem('abacus_admin_token')
    if (!token) navigate('/')
  }, [navigate])

  const handleLogout = () => {
    localStorage.removeItem('abacus_admin_token')
    navigate('/')
  }

  const NAV = [
    { id: 'overview',  icon: '📊', label: 'Dashboard' },
    { id: 'students',  icon: '👥', label: 'Students' },
    { id: 'answers',   icon: '🎯', label: 'Student Answers' },
    { id: 'teachers',  icon: '👨‍🏫', label: 'Teachers' },
    { id: 'builder',   icon: '📝', label: 'Question Builder' },
    { id: 'qbank',     icon: '📚', label: 'Question Bank (Legacy)' },
    { id: 'perf',      icon: '📈', label: 'Performance' },
  ]

  return (
    <div className="admin-layout" data-sidebar={sidebarOpen ? 'open' : 'closed'} style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      
      {/* Sidebar Overlay (Mobile only) */}
      {sidebarOpen && typeof window !== 'undefined' && window.innerWidth <= 991 && (
        <div 
          onClick={() => setSidebarOpen(false)}
          style={{
            position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh',
            background: 'rgba(0,0,0,0.5)', zIndex: 40, backdropFilter: 'blur(3px)'
          }} 
        />
      )}

      {/* Sidebar */}
      <aside className="admin-sidebar" style={{ transition: 'transform 0.3s ease, width 0.3s ease' }}>
        <div style={{ display: 'flex', flexDirection: 'column', width: '100%', overflow: 'hidden' }}>
          <div className="admin-sidebar__logo" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '0.4rem', width: '100%' }}>
            <img src="/brand-logo.jpeg" alt="Brain Mantra Logo" style={{ width: 40, height: 40, borderRadius: 10 }} />
            <h2 style={{ fontSize: '0.95rem' }}>Admin Portal</h2>
            <p>Brain Mantra</p>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', width: '100%', overflowY: 'auto' }}>
            {NAV.map(n => (
              <button key={n.id}
                className={`admin-nav-item ${tab === n.id ? 'active' : ''}`}
                onClick={() => { setTab(n.id); if (window.innerWidth <= 991) setSidebarOpen(false); }}
              >
                <span>{n.icon}</span> {n.label}
              </button>
            ))}
          </div>
        </div>
        <div style={{ width: '100%', padding: '0.5rem 1rem 0' }}>
          <button className="btn btn-ghost btn-sm btn-block" onClick={handleLogout} style={{ justifyContent: 'center' }}>Sign Out</button>
        </div>
      </aside>

      {/* Main content */}
      <main className="admin-main" style={{ transition: 'margin-left 0.3s ease', display: 'flex', flexDirection: 'column' }}>
        {/* Portal Header */}
        <header style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '2rem',
          padding: '0.75rem 1rem',
          background: 'rgba(12,14,21,0.7)',
          backdropFilter: 'blur(20px)',
          WebkitBackdropFilter: 'blur(20px)',
          borderRadius: 16,
          border: '1px solid rgba(255,255,255,0.06)',
          borderTop: '1px solid rgba(255,255,255,0.1)',
          boxShadow: '0 4px 24px rgba(0,0,0,0.3), 0 1px 0 rgba(255,255,255,0.05) inset',
          position: 'sticky',
          top: '1rem',
          zIndex: 30,
        }}>
          <button 
            onClick={() => setSidebarOpen(!sidebarOpen)}
            style={{
              background: sidebarOpen ? 'rgba(245,200,66,0.12)' : 'rgba(255,255,255,0.04)',
              border: `1px solid ${sidebarOpen ? 'rgba(245,200,66,0.3)' : 'rgba(255,255,255,0.08)'}`,
              color: sidebarOpen ? 'var(--accent-gold)' : 'var(--text-secondary)',
              fontSize: '1.1rem', cursor: 'pointer',
              width: 38, height: 38, display: 'flex', alignItems: 'center', justifyContent: 'center',
              borderRadius: '10px', transition: 'all 0.2s ease',
              boxShadow: sidebarOpen ? '0 0 12px rgba(245,200,66,0.2)' : 'none'
            }}
          >
            {sidebarOpen ? '✕' : '☰'}
          </button>
          <div style={{ flex: 1, display: 'flex', justifyContent: 'center' }}>
            <span style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 700,
              fontSize: '0.95rem',
              background: 'linear-gradient(135deg, #fde68a, var(--admin-primary))',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              backgroundClip: 'text',
              filter: 'drop-shadow(0 0 8px rgba(245,200,66,0.3))'
            }}>Brain Mantra Admin Panel</span>
          </div>
        </header>

        <div style={{ flex: 1 }}>
          { tab === 'overview'  && <OverviewTab /> }
          { tab === 'students'  && <StudentsTab /> }
          { tab === 'answers'   && <SubmissionManagementTab /> }
          { tab === 'teachers'  && <TeachersTab /> }
          { tab === 'builder'   && <CustomFormsTab /> }
          { tab === 'qbank'     && <QuestionBankTab /> }
          { tab === 'perf'      && <PerformanceTab /> }
        </div>
      </main>
    </div>
  )
}
