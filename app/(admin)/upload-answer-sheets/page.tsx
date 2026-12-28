'use client';

import { useEffect, useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { AlertTriangle, CheckCircle2, Link as LinkIcon, FileText, Image, Pin } from 'lucide-react';

interface Test {
  _id: string; testId: string; title: string;
  subject: string; department: string; examType: string;
  year: number; division: string;
  examDate: string; totalMarks: number;
}

interface Student { userId: string; name: string; division: string; }

interface UploadedSheet {
  submissionId: string; studentId: string; studentName: string;
  fileName: string; status: string; uploadedAt: string;
}

/* ─── Cursor ─── */
function DashCursor() {
  const dotRef  = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let dx = window.innerWidth / 2, dy = window.innerHeight / 2;
    let rx = dx, ry = dy;
    let raf: number;
    const onMove = (e: MouseEvent) => { dx = e.clientX; dy = e.clientY; };
    window.addEventListener('mousemove', onMove);
    const loop = () => {
      if (dotRef.current)  { dotRef.current.style.left  = dx + 'px'; dotRef.current.style.top  = dy + 'px'; }
      rx += (dx - rx) * 0.11; ry += (dy - ry) * 0.11;
      if (ringRef.current) { ringRef.current.style.left = rx + 'px'; ringRef.current.style.top = ry + 'px'; }
      raf = requestAnimationFrame(loop);
    };
    loop();
    return () => { window.removeEventListener('mousemove', onMove); cancelAnimationFrame(raf); };
  }, []);
  return (
    <>
      <div ref={dotRef}  className="c-dot" />
      <div ref={ringRef} className="c-ring" />
    </>
  );
}

export default function UploadAnswerSheetsPage() {
  const router = useRouter();
  const [tests, setTests]               = useState<Test[]>([]);
  const [selectedTest, setSelectedTest] = useState<Test | null>(null);
  const [file, setFile]                 = useState<File | null>(null);
  const [filePreview, setFilePreview]   = useState<string | null>(null);
  const [loading, setLoading]           = useState(false);
  const [uploading, setUploading]       = useState(false);
  const [error, setError]               = useState('');
  const [success, setSuccess]           = useState('');
  const [blockchainInfo, setBlockchainInfo] = useState<{
    submissionId: string; blockchainTxHash: string; fileHash: string;
  } | null>(null);

  const [students, setStudents]               = useState<Student[]>([]);
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [studentSearch, setStudentSearch]     = useState('');
  const [classCounts, setClassCounts]         = useState({ total: 0, uploaded: 0 });
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [confirming, setConfirming]           = useState(false);
  const latestTestId = useRef('');
  const [uploadedSheets, setUploadedSheets]   = useState<UploadedSheet[]>([]);
  const [voidTarget, setVoidTarget]           = useState<string | null>(null);
  const [voidReason, setVoidReason]           = useState('');
  const [voiding, setVoiding]                 = useState(false);

  useEffect(() => { fetchTests(); }, []);

  const fetchTests = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/admin/upload-answer-sheet');
      if (!res.ok) {
        if (res.status === 401) { router.push('/login'); return; }
        throw new Error('Failed to fetch tests');
      }
      const data = await res.json();
      setTests(data.data.tests);
    } catch (err: any) {
      setError(err.message || 'Failed to load tests');
    } finally {
      setLoading(false);
    }
  };

  const fetchStudents = async (testId: string) => {
    latestTestId.current = testId;
    try {
      setLoadingStudents(true);
      const res  = await fetch(`/api/admin/upload-answer-sheet?testId=${encodeURIComponent(testId)}`);
      const data = await res.json();
      if (latestTestId.current !== testId) return; // another test was picked meanwhile
      if (!res.ok) throw new Error(data.error || 'Failed to fetch students');
      setStudents(data.data.students);
      setUploadedSheets(data.data.uploadedSheets);
      setClassCounts({ total: data.data.totalStudents, uploaded: data.data.uploadedCount });
    } catch (err: any) {
      if (latestTestId.current === testId) setError(err.message || 'Failed to load students');
    } finally {
      if (latestTestId.current === testId) setLoadingStudents(false);
    }
  };

  const handleSelectTest = (test: Test) => {
    if (uploading || voiding) return;
    setSelectedTest(test);
    setUploadedSheets([]); setVoidTarget(null); setVoidReason('');
    setStudents([]); setSelectedStudent(null); setStudentSearch('');
    setClassCounts({ total: 0, uploaded: 0 });
    setConfirming(false); setError('');
    fetchStudents(test.testId);
  };

  const handleVoid = async (sheet: UploadedSheet) => {
    if (!selectedTest || voiding) return;
    try {
      setVoiding(true); setError(''); setSuccess(''); setBlockchainInfo(null);
      const res  = await fetch('/api/admin/void-answer-sheet', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ submissionId: sheet.submissionId, reason: voidReason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not void the sheet');
      setSuccess(`Sheet for ${sheet.studentName} (${sheet.studentId}) voided. You can now upload the correct one.`);
    } catch (err: any) {
      setError(err.message || 'Could not void the sheet');
    } finally {
      setVoiding(false); setVoidTarget(null); setVoidReason('');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      fetchStudents(selectedTest.testId);
    }
  };

  // Enter in a text box must not submit the upload form
  const blockEnter = (e: React.KeyboardEvent) => { if (e.key === 'Enter') e.preventDefault(); };

  const search = studentSearch.trim().toLowerCase();
  const visibleStudents = students.filter(st =>
    st.name.toLowerCase().includes(search) || st.userId.toLowerCase().includes(search)
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = ''; // lets the same file be picked again
    setConfirming(false);
    if (!f) { setFile(null); setFilePreview(null); return; }
    const allowed = ['application/pdf', 'image/jpeg', 'image/png', 'image/jpg'];
    if (!allowed.includes(f.type)) {
      setError('Only PDF, JPEG, and PNG files are allowed');
      setFile(null); return;
    }
    if (f.size > 10 * 1024 * 1024) {
      setError(`File size (${(f.size / 1024 / 1024).toFixed(2)} MB) exceeds 10 MB limit`);
      setFile(null); return;
    }
    setFile(f); setError('');
    if (f.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = (ev) => setFilePreview(ev.target?.result as string);
      reader.readAsDataURL(f);
    } else { setFilePreview(null); }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (uploading) return;
    if (!selectedTest)    { setError('Please select a test'); return; }
    if (!selectedStudent) { setError('Please select a student'); return; }
    if (!file)            { setError('Please select a file to upload'); return; }
    // The on-chain record is permanent, so the first click only asks to confirm
    if (!confirming) { setError(''); setSuccess(''); setBlockchainInfo(null); setConfirming(true); return; }
    try {
      setUploading(true); setError('');
      const formData = new FormData();
      formData.append('testId', selectedTest.testId);
      formData.append('studentId', selectedStudent.userId);
      formData.append('answerSheet', file);
      const res  = await fetch('/api/admin/upload-answer-sheet', { method: 'POST', body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed');
      const { submissionId, blockchainTxHash, fileHash } = data.data;
      setBlockchainInfo({ submissionId, blockchainTxHash, fileHash });
      setSuccess(`Answer sheet for ${selectedStudent.name} (${selectedStudent.userId}) recorded on blockchain.`);
      setFile(null); setFilePreview(null); setSelectedStudent(null); setStudentSearch('');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      fetchStudents(selectedTest.testId);
    } catch (err: any) {
      setError(err.message || 'Failed to upload answer sheet');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setUploading(false); setConfirming(false);
    }
  };

  /* ── Loading screen ── */
  if (loading) return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&family=Bebas+Neue&display=swap');
        html,body{background:#050505!important;margin:0;font-family:'Inter',sans-serif;cursor:none!important;}
        @keyframes spin{to{transform:rotate(360deg);}}
        .c-dot{position:fixed;width:7px;height:7px;background:#fff;border-radius:50%;pointer-events:none;z-index:99999;transform:translate(-50%,-50%);mix-blend-mode:difference;}
        .c-ring{position:fixed;width:32px;height:32px;border:1px solid rgba(255,255,255,0.6);border-radius:50%;pointer-events:none;z-index:99998;transform:translate(-50%,-50%);mix-blend-mode:difference;}
      `}</style>
      <DashCursor />
      <div style={{ minHeight: '100vh', background: '#050505', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ width: 36, height: 36, borderRadius: '50%', border: '2px solid rgba(255,255,255,0.07)', borderTop: '2px solid rgba(255,255,255,0.5)', animation: 'spin 0.7s linear infinite', margin: '0 auto' }} />
          <p style={{ marginTop: '1rem', fontSize: '0.88rem', fontWeight: 500, color: 'rgba(255,255,255,0.4)', letterSpacing: '0.06em' }}>
            Loading tests…
          </p>
        </div>
      </div>
    </>
  );

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&family=Bebas+Neue&display=swap');
        *,*::before,*::after{box-sizing:border-box;margin:0;padding:0;}
        html{background:#050505!important;color-scheme:dark;}
        body{background:#050505!important;color:#f0f0f0;font-family:'Inter',system-ui,sans-serif;overflow-x:hidden;cursor:none!important;}

        /* ── Cursor ── */
        .c-dot{position:fixed;width:7px;height:7px;background:#fff;border-radius:50%;pointer-events:none;z-index:99999;transform:translate(-50%,-50%);mix-blend-mode:difference;}
        .c-ring{position:fixed;width:32px;height:32px;border:1px solid rgba(255,255,255,0.6);border-radius:50%;pointer-events:none;z-index:99998;transform:translate(-50%,-50%);mix-blend-mode:difference;}

        @keyframes spin    { to{transform:rotate(360deg);} }
        @keyframes fadeUp  { from{opacity:0;transform:translateY(16px);} to{opacity:1;transform:translateY(0);} }

        .upload-page-scroll::-webkit-scrollbar{width:3px;}
        .upload-page-scroll::-webkit-scrollbar-track{background:transparent;}
        .upload-page-scroll::-webkit-scrollbar-thumb{background:rgba(255,255,255,0.1);border-radius:10px;}

        .test-card{
          background:rgba(255,255,255,0.025);
          border:1px solid rgba(255,255,255,0.08);
          border-radius:12px; padding:1.1rem 1.25rem;
          cursor:pointer;
          transition:background 0.2s, border-color 0.2s, transform 0.2s;
        }
        .test-card:hover{
          background:rgba(255,255,255,0.04);
          border-color:rgba(255,255,255,0.15);
          transform:translateY(-1px);
        }
        .test-card.selected{
          background:rgba(255,255,255,0.06);
          border-color:rgba(255,255,255,0.3);
          box-shadow:0 0 0 1px rgba(255,255,255,0.08), 0 4px 20px rgba(0,0,0,0.3);
        }

        .drop-zone{
          border:1.5px dashed rgba(255,255,255,0.12);
          border-radius:14px; padding:2.5rem 1.5rem;
          text-align:center;
          transition:border-color 0.2s, background 0.2s;
          background:rgba(255,255,255,0.015);
        }
        .drop-zone:hover{
          border-color:rgba(255,255,255,0.28);
          background:rgba(255,255,255,0.03);
        }
        .drop-zone.has-file{
          border-style:solid;
          border-color:rgba(255,255,255,0.18);
          background:rgba(255,255,255,0.03);
        }

        .submit-btn{
          width:100%; padding:0.9rem;
          background:#f0f0f0; color:#000;
          font-family:inherit; font-size:0.95rem; font-weight:800;
          border:none; border-radius:10px; cursor:none;
          letter-spacing:0.01em;
          transition:opacity 0.2s, box-shadow 0.2s;
          box-shadow:0 0 20px rgba(255,255,255,0.1);
          display:flex; align-items:center; justify-content:center; gap:0.5rem;
        }
        .submit-btn:hover:not(:disabled){
          opacity:0.88;
          box-shadow:0 0 30px rgba(255,255,255,0.18);
        }
        .submit-btn:disabled{
          opacity:0.3; cursor:not-allowed;
          box-shadow:none;
        }

        .cancel-btn{
          padding:0.9rem 1.75rem;
          background:rgba(255,255,255,0.05);
          border:1px solid rgba(255,255,255,0.1);
          border-radius:10px; cursor:none;
          font-family:inherit; font-size:0.88rem; font-weight:600;
          color:rgba(255,255,255,0.55);
          text-decoration:none; display:flex; align-items:center;
          transition:background 0.2s, color 0.2s;
        }
        .cancel-btn:hover{
          background:rgba(255,255,255,0.08);
          color:rgba(255,255,255,0.85);
        }

        .void-btn{
          flex-shrink:0; padding:0.4rem 0.9rem;
          background:rgba(239,68,68,0.1); border:1px solid rgba(239,68,68,0.3);
          border-radius:8px; cursor:none; font-family:inherit;
          font-size:0.78rem; font-weight:700; color:rgba(252,165,165,0.95);
        }
        .void-btn.neutral{ background:rgba(255,255,255,0.05); border-color:rgba(255,255,255,0.12); color:rgba(255,255,255,0.65); }
        .void-btn:disabled{ opacity:0.4; }

        .section-label{
          font-size:0.68rem; font-weight:800;
          letter-spacing:0.16em; text-transform:uppercase;
          color:rgba(255,255,255,0.35); margin-bottom:0.75rem;
        }

        .fade-up{ animation:fadeUp 0.5s ease both; }
      `}</style>

      <DashCursor />

      <div style={{ minHeight: '100vh', background: '#050505', fontFamily: "'Inter', system-ui, sans-serif" }}>

        {/* ── Top Nav ── */}
        <nav style={{
          height: 52, background: 'rgba(5,5,5,0.9)',
          borderBottom: '1px solid rgba(255,255,255,0.07)',
          backdropFilter: 'blur(20px)',
          display: 'flex', alignItems: 'center',
          padding: '0 1.75rem', justifyContent: 'space-between',
          position: 'sticky', top: 0, zIndex: 50,
        }}>
          <Link href="/audit-dashboard" style={{
            display: 'flex', alignItems: 'center', gap: '0.45rem',
            fontSize: '0.85rem', fontWeight: 600,
            color: 'rgba(255,255,255,0.45)', textDecoration: 'none',
            transition: 'color 0.2s',
          }}
            onMouseEnter={e => (e.currentTarget.style.color = 'rgba(255,255,255,0.85)')}
            onMouseLeave={e => (e.currentTarget.style.color = 'rgba(255,255,255,0.45)')}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M19 12H5M12 19l-7-7 7-7"/>
            </svg>
            Admin Dashboard
          </Link>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.78rem', color: 'rgba(255,255,255,0.28)', fontWeight: 500 }}>
            GRADEX
            <span style={{ color: 'rgba(255,255,255,0.18)' }}>/</span>
            <span style={{ color: 'rgba(255,255,255,0.55)' }}>Upload</span>
          </div>

          <div style={{ width: 120 }} />
        </nav>

        {/* ── Page body ── */}
        <div style={{ maxWidth: 680, margin: '0 auto', padding: '2.25rem 1.25rem 4rem' }}>

          {/* Page heading */}
          <div className="fade-up" style={{ marginBottom: '2rem' }}>
            <div style={{
              fontSize: '0.68rem', fontWeight: 800, letterSpacing: '0.18em',
              textTransform: 'uppercase' as const,
              color: 'rgba(255,255,255,0.3)', marginBottom: '0.55rem',
            }}>
              Admin Portal
            </div>
            <h1 style={{
              fontFamily: "'Bebas Neue', sans-serif",
              fontSize: 'clamp(2.4rem, 5vw, 3.5rem)',
              lineHeight: 0.95, color: '#ffffff', letterSpacing: '0.01em',
            }}>
              UPLOAD<br/>
              <span style={{ WebkitTextStroke: '0.5px rgba(255,255,255,0.9)', color: 'transparent' }}>
                ANSWER SHEETS
              </span>
            </h1>
          </div>

          {/* ── Error Banner ── */}
          {error && (
            <div className="fade-up" style={{
              marginBottom: '1.25rem', padding: '1rem 1.25rem',
              background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)',
              borderRadius: 12, display: 'flex', alignItems: 'flex-start', gap: '0.65rem',
            }}>
              <AlertTriangle size={18} style={{ flexShrink: 0 }} />
              <p style={{ fontSize: '0.88rem', fontWeight: 600, color: 'rgba(252,165,165,0.95)' }}>
                {error}
              </p>
            </div>
          )}

          {/* ── Success Banner ── */}
          {success && (
            <div className="fade-up" style={{
              marginBottom: '1.25rem', padding: '1rem 1.25rem',
              background: 'rgba(34,197,94,0.08)', border: '1px solid rgba(34,197,94,0.25)',
              borderRadius: 12, display: 'flex', alignItems: 'flex-start', gap: '0.65rem',
            }}>
              <CheckCircle2 size={18} style={{ flexShrink: 0 }} />
              <p style={{ fontSize: '0.88rem', fontWeight: 600, color: 'rgba(74,222,128,0.95)' }}>
                {success}
              </p>
            </div>
          )}

          {/* ── Blockchain Info Card ── */}
          {blockchainInfo && (
            <div className="fade-up" style={{
              marginBottom: '1.5rem', padding: '1.25rem',
              background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.1)',
              borderRadius: 14, position: 'relative', overflow: 'hidden',
            }}>
              {/* Glow orb */}
              <div style={{
                position: 'absolute', top: -30, right: -30, width: 100, height: 100,
                borderRadius: '50%', background: 'rgba(167,139,250,0.12)',
                filter: 'blur(30px)', pointerEvents: 'none',
              }} />

              <div style={{
                fontSize: '0.68rem', fontWeight: 800, letterSpacing: '0.16em',
                textTransform: 'uppercase' as const,
                color: 'rgba(167,139,250,0.85)', marginBottom: '1rem',
                display: 'flex', alignItems: 'center', gap: '0.4rem',
              }}>
                <LinkIcon size={18} /> Blockchain Verification
              </div>

              {[
                { label: 'Submission ID',       val: blockchainInfo.submissionId,     link: null },
                { label: 'File Hash (SHA-256)', val: blockchainInfo.fileHash,          link: null },
                { label: 'Transaction Hash',    val: blockchainInfo.blockchainTxHash,
                  link: `https://sepolia.etherscan.io/tx/${blockchainInfo.blockchainTxHash}` },
              ].map(row => (
                <div key={row.label} style={{ marginBottom: '0.85rem' }}>
                  <div style={{
                    fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.08em',
                    textTransform: 'uppercase' as const,
                    color: 'rgba(255,255,255,0.3)', marginBottom: '0.25rem',
                  }}>
                    {row.label}
                  </div>
                  {row.link ? (
                    <a href={row.link} target="_blank" style={{
                      fontSize: '0.78rem', fontWeight: 500,
                      color: 'rgba(167,139,250,0.9)', wordBreak: 'break-all',
                      fontFamily: 'monospace', textDecoration: 'none',
                    }}
                      onMouseEnter={e => (e.currentTarget.style.color = 'rgba(216,180,254,1)')}
                      onMouseLeave={e => (e.currentTarget.style.color = 'rgba(167,139,250,0.9)')}
                    >
                      {row.val} ↗
                    </a>
                  ) : (
                    <div style={{
                      fontSize: '0.78rem', fontWeight: 500,
                      color: 'rgba(255,255,255,0.55)', wordBreak: 'break-all',
                      fontFamily: 'monospace',
                    }}>
                      {row.val}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* ── Form ── */}
          <form onSubmit={handleSubmit}>

            {/* ── Step 1: Select Test ── */}
            <div className="fade-up" style={{
              background: '#090909', border: '1px solid rgba(255,255,255,0.08)',
              borderRadius: 16, padding: '1.5rem', marginBottom: '1rem',
              animationDelay: '0.05s',
            }}>
              <div className="section-label">Step 1 — Select Test</div>

              {tests.length === 0 ? (
                <div style={{
                  padding: '1.75rem', textAlign: 'center',
                  background: 'rgba(251,191,36,0.06)', border: '1px solid rgba(251,191,36,0.2)',
                  borderRadius: 12,
                }}>
                  <div style={{ fontSize: '1.5rem', marginBottom: '0.5rem' }}>📭</div>
                  <p style={{ fontSize: '0.92rem', fontWeight: 700, color: 'rgba(253,224,71,0.9)', marginBottom: '0.3rem' }}>
                    No tests created yet
                  </p>
                  <p style={{ fontSize: '0.8rem', fontWeight: 500, color: 'rgba(253,224,71,0.55)' }}>
                    Tests appear here once a teacher creates them.
                  </p>
                </div>
              ) : (
                <div className="upload-page-scroll" style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', maxHeight: 420, overflowY: 'auto', padding: 2 }}>
                  {tests.map(test => {
                    const isSelected = selectedTest?._id === test._id;
                    return (
                      <div
                        key={test._id}
                        onClick={() => handleSelectTest(test)}
                        className={`test-card${isSelected ? ' selected' : ''}`}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem' }}>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.3rem' }}>
                              {/* Radio dot */}
                              <div style={{
                                width: 16, height: 16, borderRadius: '50%', flexShrink: 0,
                                border: `2px solid ${isSelected ? 'rgba(255,255,255,0.8)' : 'rgba(255,255,255,0.2)'}`,
                                background: isSelected ? 'rgba(255,255,255,0.9)' : 'transparent',
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                transition: 'all 0.2s',
                              }}>
                                {isSelected && <div style={{ width: 6, height: 6, borderRadius: '50%', background: '#000' }} />}
                              </div>
                              <span style={{ fontSize: '0.95rem', fontWeight: 700, color: isSelected ? '#ffffff' : 'rgba(255,255,255,0.8)' }}>
                                {test.title}
                              </span>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', paddingLeft: '1.4rem', flexWrap: 'wrap' as const }}>
                              <span style={{ fontSize: '0.78rem', fontWeight: 500, color: 'rgba(255,255,255,0.45)' }}>
                                {test.subject}
                              </span>
                              <span style={{ width: 3, height: 3, borderRadius: '50%', background: 'rgba(255,255,255,0.2)', flexShrink: 0 }} />
                              <span style={{
                                fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.07em',
                                textTransform: 'uppercase' as const,
                                padding: '0.15rem 0.5rem', borderRadius: 100,
                                background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)',
                                color: 'rgba(255,255,255,0.5)',
                              }}>
                                {test.examType}
                              </span>
                              <span style={{ fontSize: '0.78rem', fontWeight: 500, color: 'rgba(255,255,255,0.45)' }}>
                                {test.department} · Year {test.year} · {test.division === 'ALL' ? 'All divisions' : `Div ${test.division}`}
                              </span>
                            </div>
                            <div style={{ fontSize: '0.74rem', fontWeight: 500, color: 'rgba(255,255,255,0.28)', paddingLeft: '1.4rem', marginTop: '0.25rem' }}>
                              Exam date: {new Date(test.examDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                            </div>
                          </div>

                          {/* Marks */}
                          <div style={{ textAlign: 'right', flexShrink: 0 }}>
                            <div style={{ fontSize: '0.65rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase' as const, color: 'rgba(255,255,255,0.28)', marginBottom: '0.2rem' }}>
                              Total Marks
                            </div>
                            <div style={{ fontFamily: "'Bebas Neue', sans-serif", fontSize: '1.8rem', lineHeight: 1, color: '#ffffff' }}>
                              {test.totalMarks}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* ── Step 2: Select Student ── */}
            <div className="fade-up" style={{
              background: '#090909', border: '1px solid rgba(255,255,255,0.08)',
              borderRadius: 16, padding: '1.5rem', marginBottom: '1rem',
              animationDelay: '0.08s',
            }}>
              <div className="section-label">Step 2 — Select Student</div>

              {!selectedTest ? (
                <p style={{ fontSize: '0.85rem', color: 'rgba(255,255,255,0.4)' }}>Select a test first.</p>
              ) : loadingStudents ? (
                <p style={{ fontSize: '0.85rem', color: 'rgba(255,255,255,0.4)' }}>Loading students…</p>
              ) : (
                <>
                  <p style={{ fontSize: '0.8rem', color: 'rgba(255,255,255,0.45)', marginBottom: '0.75rem' }}>
                    {classCounts.uploaded} of {classCounts.total} sheets uploaded
                  </p>
                  {students.length === 0 ? (
                    <p style={{ fontSize: '0.85rem', color: 'rgba(253,224,71,0.8)' }}>
                      {classCounts.total === 0 ? 'No students found in this class.' : 'Every sheet for this test is uploaded.'}
                    </p>
                  ) : (
                    <>
                      <input
                        type="text" value={studentSearch} aria-label="Search students"
                        onChange={e => setStudentSearch(e.target.value)}
                        onKeyDown={blockEnter}
                        placeholder="Search by name or student ID"
                        style={{
                          width: '100%', padding: '0.7rem 0.9rem', marginBottom: '0.6rem',
                          background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.12)',
                          borderRadius: 10, color: '#fff', fontFamily: 'inherit', fontSize: '0.88rem', outline: 'none',
                        }}
                      />
                      <div className="upload-page-scroll" style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', maxHeight: 260, overflowY: 'auto', padding: 2 }}>
                        {visibleStudents.map(st => (
                          <button
                            key={st.userId} type="button" disabled={uploading}
                            aria-pressed={selectedStudent?.userId === st.userId}
                            onClick={() => { setSelectedStudent(st); setConfirming(false); }}
                            className={`test-card${selectedStudent?.userId === st.userId ? ' selected' : ''}`}
                            style={{ padding: '0.7rem 1rem', display: 'flex', justifyContent: 'space-between', gap: '1rem', width: '100%', flexShrink: 0, textAlign: 'left', fontFamily: 'inherit', color: '#fff', fontSize: '0.88rem', fontWeight: 600 }}
                          >
                            <span>{st.name}</span>
                            <span style={{ color: 'rgba(255,255,255,0.45)', fontWeight: 500 }}>{st.userId} · Div {st.division}</span>
                          </button>
                        ))}
                        {visibleStudents.length === 0 && (
                          <p style={{ fontSize: '0.85rem', color: 'rgba(255,255,255,0.4)' }}>No matching students.</p>
                        )}
                      </div>
                    </>
                  )}

                  {uploadedSheets.length > 0 && (
                    <details style={{ marginTop: '1rem' }}>
                      <summary style={{ fontSize: '0.82rem', fontWeight: 600, color: 'rgba(255,255,255,0.6)' }}>
                        Uploaded sheets ({uploadedSheets.length}): void a wrong upload
                      </summary>
                      <div className="upload-page-scroll" style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', maxHeight: 300, overflowY: 'auto', marginTop: '0.6rem' }}>
                        {uploadedSheets.map(sheet => (
                          <div key={sheet.submissionId} style={{ flexShrink: 0, padding: '0.7rem 1rem', borderRadius: 10, background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.08)' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#fff' }}>{sheet.studentName} · {sheet.studentId}</div>
                                <div style={{ fontSize: '0.76rem', color: 'rgba(255,255,255,0.4)', wordBreak: 'break-all' }}>{sheet.fileName}</div>
                              </div>
                              {sheet.status !== 'uploaded' ? (
                                <span style={{ flexShrink: 0, fontSize: '0.76rem', color: 'rgba(255,255,255,0.4)' }}>Evaluation started</span>
                              ) : voidTarget !== sheet.submissionId && (
                                <button type="button" className="void-btn" disabled={uploading || voiding}
                                  aria-label={`Void sheet for ${sheet.studentId}`}
                                  onClick={() => { setVoidTarget(sheet.submissionId); setVoidReason(''); }}>
                                  Void
                                </button>
                              )}
                            </div>
                            {voidTarget === sheet.submissionId && (
                              <div style={{ marginTop: '0.7rem' }}>
                                <input
                                  type="text" autoFocus maxLength={500} value={voidReason} aria-label="Reason for voiding"
                                  onChange={e => setVoidReason(e.target.value)} onKeyDown={blockEnter}
                                  placeholder="Reason, e.g. uploaded for the wrong student"
                                  style={{
                                    width: '100%', padding: '0.6rem 0.8rem', marginBottom: '0.6rem',
                                    background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.12)',
                                    borderRadius: 8, color: '#fff', fontFamily: 'inherit', fontSize: '0.85rem', outline: 'none',
                                  }}
                                />
                                <div style={{ display: 'flex', gap: '0.5rem' }}>
                                  <button type="button" className="void-btn" disabled={voiding || voidReason.trim().length < 5} onClick={() => handleVoid(sheet)}>
                                    {voiding ? 'Voiding…' : 'Confirm Void'}
                                  </button>
                                  <button type="button" className="void-btn neutral" disabled={voiding} onClick={() => setVoidTarget(null)}>Keep</button>
                                </div>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
                </>
              )}
            </div>

            {/* ── Step 3: File Upload ── */}
            <div className="fade-up" style={{
              background: '#090909', border: '1px solid rgba(255,255,255,0.08)',
              borderRadius: 16, padding: '1.5rem', marginBottom: '1rem',
              animationDelay: '0.1s',
            }}>
              <div className="section-label">Step 3 — Upload Answer Sheet</div>

              <input
                type="file" id="file-upload"
                accept="application/pdf,image/jpeg,image/png,image/jpg"
                onChange={handleFileChange}
                style={{ display: 'none' }}
                disabled={!selectedStudent || uploading}
              />

              <label
                htmlFor="file-upload"
                style={{ display: 'block', cursor: selectedStudent ? 'none' : 'not-allowed', opacity: selectedStudent ? 1 : 0.4 }}
              >
                <div className={`drop-zone${file ? ' has-file' : ''}`}>
                  {file ? (
                    <>
                      <div style={{ fontSize: '2.5rem', marginBottom: '0.75rem' }}>
                        {file.type === 'application/pdf' ? <FileText size={18} /> : <Image size={18} />}
                      </div>
                      <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#ffffff', marginBottom: '0.3rem' }}>
                        {file.name}
                      </div>
                      <div style={{ fontSize: '0.8rem', fontWeight: 500, color: 'rgba(255,255,255,0.4)' }}>
                        {(file.size / 1024 / 1024).toFixed(2)} MB · {file.type}
                      </div>
                      <button
                        type="button"
                        disabled={uploading}
                        onClick={e => { e.preventDefault(); setFile(null); setFilePreview(null); setConfirming(false); }}
                        style={{
                          marginTop: '1rem', padding: '0.4rem 1rem',
                          background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.25)',
                          borderRadius: 8, cursor: 'none', fontFamily: 'inherit',
                          fontSize: '0.8rem', fontWeight: 700, color: 'rgba(252,165,165,0.9)',
                          transition: 'background 0.2s',
                        }}
                        onMouseEnter={e => (e.currentTarget.style.background = 'rgba(239,68,68,0.18)')}
                        onMouseLeave={e => (e.currentTarget.style.background = 'rgba(239,68,68,0.1)')}
                      >
                        Remove File
                      </button>
                    </>
                  ) : (
                    <>
                      <div style={{ fontSize: '2.5rem', marginBottom: '0.75rem' }}>📁</div>
                      <div style={{ fontSize: '0.95rem', fontWeight: 700, color: 'rgba(255,255,255,0.75)', marginBottom: '0.3rem' }}>
                        Click to choose a file
                      </div>
                      <div style={{ fontSize: '0.8rem', fontWeight: 500, color: 'rgba(255,255,255,0.35)' }}>
                        PDF, JPEG, PNG · up to 10 MB
                      </div>
                    </>
                  )}
                </div>
              </label>

              {/* Image preview */}
              {filePreview && (
                <div style={{ marginTop: '1.25rem' }}>
                  <div style={{ fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase' as const, color: 'rgba(255,255,255,0.3)', marginBottom: '0.65rem' }}>
                    Preview
                  </div>
                  <img
                    src={filePreview} alt="Preview"
                    style={{
                      maxHeight: 260, display: 'block', margin: '0 auto',
                      borderRadius: 10, border: '1px solid rgba(255,255,255,0.1)',
                      boxShadow: '0 8px 32px rgba(0,0,0,0.4)',
                    }}
                  />
                </div>
              )}
            </div>

            {/* ── Important Notes ── */}
            <div className="fade-up" style={{
              background: '#090909', border: '1px solid rgba(255,255,255,0.08)',
              borderRadius: 16, padding: '1.25rem 1.5rem', marginBottom: '1.5rem',
              animationDelay: '0.15s',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.85rem' }}>
                <Pin size={18} />
                <div className="section-label" style={{ marginBottom: 0 }}>Important Notes</div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                {[
                  'Check that the scan is clear and has every page',
                  'A unique SHA-256 hash will be generated to ensure integrity',
                  'This hash will be stored on-chain for immutability',
                  'A wrong upload can be voided only until evaluation starts',
                  'The student can view the sheet as soon as it is uploaded',
                ].map((note, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: '0.6rem' }}>
                    <div style={{
                      width: 18, height: 18, borderRadius: '50%', flexShrink: 0, marginTop: '0.05rem',
                      background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: '0.6rem', fontWeight: 800, color: 'rgba(255,255,255,0.4)',
                    }}>
                      {i + 1}
                    </div>
                    <span style={{ fontSize: '0.82rem', fontWeight: 500, color: 'rgba(255,255,255,0.5)', lineHeight: 1.5 }}>
                      {note}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* ── Confirm ── */}
            {confirming && selectedTest && selectedStudent && file && (
              <div role="alert" style={{
                marginBottom: '1rem', padding: '1rem 1.25rem',
                background: 'rgba(251,191,36,0.07)', border: '1px solid rgba(251,191,36,0.3)',
                borderRadius: 12, fontSize: '0.88rem', lineHeight: 1.6, color: 'rgba(253,224,71,0.95)',
              }}>
                Upload <strong>{file.name}</strong> for <strong>{selectedStudent.name} ({selectedStudent.userId})</strong> in <strong>{selectedTest.title}</strong>?
                The blockchain record is permanent, so check the student matches the sheet.
              </div>
            )}

            {/* ── Submit ── */}
            <div className="fade-up" style={{ display: 'flex', gap: '0.75rem', animationDelay: '0.2s' }}>
              <button
                type="submit"
                disabled={!selectedTest || !selectedStudent || !file || uploading || voiding}
                className="submit-btn"
              >
                {uploading ? (
                  <>
                    <div style={{
                      width: 18, height: 18, borderRadius: '50%',
                      border: '2px solid rgba(0,0,0,0.2)', borderTop: '2px solid #000',
                      animation: 'spin 0.7s linear infinite', flexShrink: 0,
                    }} />
                    Uploading to Blockchain…
                  </>
                ) : (
                  <>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                      strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1M16 8l-4-4-4 4M12 4v12"/>
                    </svg>
                    {confirming ? 'Confirm Upload' : 'Upload Answer Sheet'}
                  </>
                )}
              </button>

              {confirming && !uploading ? (
                <button type="button" className="cancel-btn" onClick={() => setConfirming(false)}>Go Back</button>
              ) : (
                <Link href="/audit-dashboard" className="cancel-btn">Cancel</Link>
              )}
            </div>

          </form>
        </div>
      </div>
    </>
  );
}
