import React, { useEffect, useMemo, useState } from 'react';
import { supabase, isSupabaseConfigured } from './supabaseClient';

const STORAGE_KEY_PREFIX = 'cadet_quiz_draft_v1_';

function calculateGrade(percent) {
  if (percent >= 90) return 'Відмінно';
  if (percent >= 75) return 'Добре';
  if (percent >= 60) return 'Задовільно';
  return 'Незадовільно';
}

function normalizeOptions(rawOptions) {
  if (Array.isArray(rawOptions)) {
    return rawOptions.map((item) =>
      typeof item === 'string' ? item : (item?.text ?? String(item ?? ''))
    );
  }
  return [];
}

export default function App() {
  const [activeTab, setActiveTab] = useState('quiz');
  const [tests, setTests] = useState([]);
  const [selectedTopic, setSelectedTopic] = useState('ALL');
  const [selectedTestId, setSelectedTestId] = useState('');
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  // Дані курсанта
  const [rank, setRank] = useState('');
  const [fullName, setFullName] = useState('');
  const [groupName, setGroupName] = useState('');

  // Стан проходження тесту
  const [stage, setStage] = useState('setup'); // setup | running | finished
  const [questions, setQuestions] = useState([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState({});
  const [remainingSec, setRemainingSec] = useState(300);
  const [totalSec, setTotalSec] = useState(300);
  const [submitting, setSubmitting] = useState(false);
  const [lastResult, setLastResult] = useState(null);

  // Вкладка «Результати»
  const [resultsList, setResultsList] = useState([]);
  const [loadingResults, setLoadingResults] = useState(false);
  const [expandedResultId, setExpandedResultId] = useState(null);

  useEffect(() => {
    async function loadTests() {
      setLoadingCatalog(true);
      setErrorMsg('');
      if (!isSupabaseConfigured || !supabase) {
        setErrorMsg('Не задано змінні середовища VITE_SUPABASE_URL та VITE_SUPABASE_ANON_KEY.');
        setLoadingCatalog(false);
        return;
      }

      const { data, error } = await supabase
        .from('tests')
        .select('id, title, topic, duration_minutes, question_count')
        .order('created_at', { ascending: true });

      if (error) {
        setErrorMsg('Помилка завантаження списку тестів: ' + error.message);
      } else {
        const list = data || [];
        setTests(list);
        const lesson5 = list.find((t) => t.id === '28efb15a-4ad9-4b9d-928b-66f0df4ab96c');
        if (lesson5) {
          setSelectedTopic(lesson5.topic || 'ALL');
          setSelectedTestId(lesson5.id);
        } else if (list.length > 0) {
          setSelectedTestId(list[0].id);
        }
      }
      setLoadingCatalog(false);
    }

    loadTests();
  }, []);

  const topics = useMemo(() => {
    const set = new Set();
    tests.forEach((t) => {
      if (t.topic) set.add(t.topic);
    });
    return Array.from(set);
  }, [tests]);

  const filteredTests = useMemo(() => {
    if (selectedTopic === 'ALL') return tests;
    return tests.filter((t) => t.topic === selectedTopic);
  }, [tests, selectedTopic]);

  const activeTest = useMemo(
    () => tests.find((t) => t.id === selectedTestId) || null,
    [tests, selectedTestId]
  );

  // Автозбереження чернетки у localStorage
  useEffect(() => {
    if (stage !== 'running' || !selectedTestId) return;
    const key = STORAGE_KEY_PREFIX + selectedTestId;
    const payload = {
      rank,
      fullName,
      groupName,
      currentIdx,
      answers,
      remainingSec,
      totalSec,
      questions,
    };
    try {
      localStorage.setItem(key, JSON.stringify(payload));
    } catch (_) {
      // Ігноруємо помилки квоти сховища
    }
  }, [stage, selectedTestId, rank, fullName, groupName, currentIdx, answers, remainingSec, totalSec, questions]);

  // Гарячі клавіші 1-4, стрілки та Enter
  useEffect(() => {
    if (stage !== 'running') return;
    function onKeyDown(e) {
      const tag = e.target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'select' || tag === 'textarea') return;

      const q = questions[currentIdx];
      if (!q) return;

      if (['1', '2', '3', '4'].includes(e.key)) {
        const idx = Number(e.key) - 1;
        if (idx < q.options.length) {
          setAnswers((prev) => ({ ...prev, [q.id]: idx }));
        }
      } else if (e.key === 'ArrowRight' || e.key === 'Enter') {
        e.preventDefault();
        if (currentIdx < questions.length - 1) {
          setCurrentIdx((prev) => prev + 1);
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (currentIdx > 0) {
          setCurrentIdx((prev) => prev - 1);
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stage, questions, currentIdx]);

  // Таймер зворотного відліку
  useEffect(() => {
    if (stage !== 'running') return;
    const interval = setInterval(() => {
      setRemainingSec((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          handleFinishQuiz(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [stage]);

  async function handleStartQuiz(e) {
    e.preventDefault();
    setErrorMsg('');

    if (!fullName.trim() || !groupName.trim()) {
      setErrorMsg("Заповніть обов'язкові поля: ПІБ та навчальна група.");
      return;
    }
    if (!selectedTestId || !activeTest) {
      setErrorMsg('Оберіть тест/заняття зі списку.');
      return;
    }
    if (!isSupabaseConfigured || !supabase) {
      setErrorMsg('Не налаштовано підключення до Supabase.');
      return;
    }

    // Перевірка збереженого прогресу в localStorage
    const draftKey = STORAGE_KEY_PREFIX + selectedTestId;
    try {
      const rawDraft = localStorage.getItem(draftKey);
      if (rawDraft) {
        const draft = JSON.parse(rawDraft);
        if (
          Array.isArray(draft.questions) &&
          draft.questions.length > 0 &&
          draft.remainingSec > 0 &&
          window.confirm('Знайдено незвершений прогрес для цього тесту. Відновити його?')
        ) {
          setRank(draft.rank || rank);
          setFullName(draft.fullName || fullName);
          setGroupName(draft.groupName || groupName);
          setQuestions(draft.questions);
          setCurrentIdx(draft.currentIdx || 0);
          setAnswers(draft.answers || {});
          setRemainingSec(draft.remainingSec);
          setTotalSec(draft.totalSec || (activeTest.duration_minutes || 5) * 60);
          setStage('running');
          return;
        }
      }
    } catch (_) {
      // Починаємо заново
    }

    const { data: qRows, error } = await supabase
      .from('questions')
      .select('id, test_id, prompt, options, correct_index, explanation, sort_order')
      .eq('test_id', selectedTestId)
      .order('sort_order', { ascending: true });

    if (error) {
      setErrorMsg('Помилка завантаження запитань: ' + error.message);
      return;
    }

    const normalized = (qRows || []).map((row) => ({
      ...row,
      options: normalizeOptions(row.options),
      correct_index: Number(row.correct_index ?? 0),
    }));

    const limit = activeTest.question_count && activeTest.question_count > 0
      ? Math.min(activeTest.question_count, normalized.length)
      : normalized.length;

    const chosen = normalized.slice(0, limit);
    if (chosen.length === 0) {
      setErrorMsg('Для обраного заняття у базі поки немає запитань.');
      return;
    }

    const durationSeconds = (Number(activeTest.duration_minutes) || 5) * 60;
    setQuestions(chosen);
    setCurrentIdx(0);
    setAnswers({});
    setTotalSec(durationSeconds);
    setRemainingSec(durationSeconds);
    setLastResult(null);
    setStage('running');
  }

  async function handleFinishQuiz(isAuto = false) {
    if (submitting) return;
    if (!isAuto) {
      const unanswered = questions.filter((q) => answers[q.id] === undefined).length;
      const msg = unanswered > 0
        ? `Залишилося запитань без відповіді: ${unanswered}. Завершити тест?`
        : 'Завершити тестування та зберегти результат?';
      if (!window.confirm(msg)) return;
    }

    setSubmitting(true);
    setErrorMsg('');

    let correctCount = 0;
    const topicStats = {};
    const mistakes = [];

    questions.forEach((q, idx) => {
      const topicLabel = q.explanation || activeTest?.topic || 'Загальна тема';
      if (!topicStats[topicLabel]) {
        topicStats[topicLabel] = { correct: 0, total: 0 };
      }
      topicStats[topicLabel].total += 1;

      const chosenIdx = answers[q.id];
      const isCorrect = chosenIdx !== undefined && Number(chosenIdx) === Number(q.correct_index);

      if (isCorrect) {
        correctCount += 1;
        topicStats[topicLabel].correct += 1;
      } else {
        mistakes.push({
          number: idx + 1,
          prompt: q.prompt,
          topic: topicLabel,
          chosenAnswer: chosenIdx !== undefined ? (q.options[chosenIdx] ?? `Варіант ${chosenIdx + 1}`) : 'Не надано',
          correctAnswer: q.options[q.correct_index] ?? `Варіант ${q.correct_index + 1}`,
        });
      }
    });

    const totalCount = questions.length;
    const scorePercent = totalCount > 0 ? Math.round((correctCount / totalCount) * 100) : 0;
    const grade = calculateGrade(scorePercent);
    const timeSpentSeconds = Math.max(0, totalSec - remainingSec);

    const record = {
      test_id: selectedTestId,
      rank: rank.trim() || null,
      full_name: fullName.trim(),
      group_name: groupName.trim(),
      correct_count: correctCount,
      total_count: totalCount,
      score_percent: scorePercent,
      grade,
      time_spent_seconds: timeSpentSeconds,
      topic_breakdown: topicStats,
      mistakes,
    };

    if (supabase) {
      const { error } = await supabase.from('quiz_results').insert([record]);
      if (error) {
        setErrorMsg('Результат сформовано, але виникла помилка запису в Supabase: ' + error.message);
      }
    }

    try {
      localStorage.removeItem(STORAGE_KEY_PREFIX + selectedTestId);
    } catch (_) {
      // Ігноруємо
    }

    setLastResult(record);
    setStage('finished');
    setSubmitting(false);
  }

  async function loadResultsTab() {
    setActiveTab('results');
    setLoadingResults(true);
    setErrorMsg('');

    if (!isSupabaseConfigured || !supabase) {
      setErrorMsg('Не налаштовано підключення до Supabase.');
      setLoadingResults(false);
      return;
    }

    const { data, error } = await supabase
      .from('quiz_results')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) {
      setErrorMsg('Помилка завантаження результатів: ' + error.message);
    } else {
      setResultsList(data || []);
    }
    setLoadingResults(false);
  }

  const formattedTimer = useMemo(() => {
    const m = Math.floor(remainingSec / 60);
    const s = remainingSec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }, [remainingSec]);

  const currentQuestion = questions[currentIdx];

  return (
    <div className="app-shell">
      <div className="topbar">
        <div className="brand-title">Тестування особового складу</div>
        <div className="tabs">
          <button
            type="button"
            className={`tab-btn ${activeTab === 'quiz' ? 'active' : ''}`}
            onClick={() => setActiveTab('quiz')}
          >
            Тест
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === 'results' ? 'active' : ''}`}
            onClick={loadResultsTab}
          >
            Результати
          </button>
        </div>
      </div>

      {!isSupabaseConfigured && (
        <div className="alert alert-warn">
          Увага: не задано змінні середовища <strong>VITE_SUPABASE_URL</strong> або{' '}
          <strong>VITE_SUPABASE_ANON_KEY</strong>. Додайте їх у <code>.env</code> або в налаштуваннях Vercel.
        </div>
      )}

      {errorMsg && <div className="alert alert-err">{errorMsg}</div>}

      {activeTab === 'results' ? (
        <div className="card">
          <h1>Журнал результатів тестування</h1>
          {loadingResults ? (
            <p className="muted">Завантаження записів з бази даних...</p>
          ) : resultsList.length === 0 ? (
            <p className="muted">Збережених результатів поки немає.</p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table>
                <thead>
                  <tr>
                    <th>Дата</th>
                    <th>Звання / ПІБ</th>
                    <th>Група</th>
                    <th>Бали</th>
                    <th>Оцінка</th>
                    <th>Деталі</th>
                  </tr>
                </thead>
                <tbody>
                  {resultsList.map((row) => {
                    const isOpen = expandedResultId === row.id;
                    const mistakesArr = Array.isArray(row.mistakes) ? row.mistakes : [];
                    return (
                      <React.Fragment key={row.id}>
                        <tr>
                          <td>{row.created_at ? new Date(row.created_at).toLocaleString('uk-UA') : '—'}</td>
                          <td>{[row.rank, row.full_name].filter(Boolean).join(' ')}</td>
                          <td>{row.group_name}</td>
                          <td>
                            <strong>{row.correct_count}/{row.total_count}</strong> ({row.score_percent}%)
                          </td>
                          <td>{row.grade}</td>
                          <td>
                            <button
                              type="button"
                              className="tab-btn"
                              onClick={() => setExpandedResultId(isOpen ? null : row.id)}
                            >
                              {isOpen ? 'Сховати' : `Помилки (${mistakesArr.length})`}
                            </button>
                          </td>
                        </tr>
                        {isOpen && (
                          <tr>
                            <td colSpan={6} style={{ background: '#fafcfb' }}>
                              {mistakesArr.length === 0 ? (
                                <div className="muted">Помилок не допущено.</div>
                              ) : (
                                mistakesArr.map((m, i) => (
                                  <div key={i} className="mistake-card">
                                    <div>
                                      <strong>#{m.number}. {m.prompt}</strong>
                                    </div>
                                    <div className="muted">Тема: {m.topic}</div>
                                    <div>Обрано: {m.chosenAnswer}</div>
                                    <div>Правильно: <strong>{m.correctAnswer}</strong></div>
                                  </div>
                                ))
                              )}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : stage === 'setup' ? (
        <form className="card" onSubmit={handleStartQuiz}>
          <h1>Підготовка до тестування</h1>
          <p className="muted">
            Оберіть тему та заняття, вкажіть дані курсанта і розпочніть виконання тесту. Прогрес автоматично зберігається у браузері.
          </p>

          <div className="grid-2">
            <div className="field">
              <label htmlFor="topic-select">Тема</label>
              <select
                id="topic-select"
                value={selectedTopic}
                onChange={(e) => {
                  const nextTopic = e.target.value;
                  setSelectedTopic(nextTopic);
                  const matching = nextTopic === 'ALL' ? tests : tests.filter((t) => t.topic === nextTopic);
                  if (matching.length > 0 && !matching.some((t) => t.id === selectedTestId)) {
                    setSelectedTestId(matching[0].id);
                  }
                }}
                disabled={loadingCatalog}
              >
                <option value="ALL">Усі теми</option>
                {topics.map((tp) => (
                  <option key={tp} value={tp}>
                    {tp}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="test-select">Заняття / Тест</label>
              <select
                id="test-select"
                value={selectedTestId}
                onChange={(e) => setSelectedTestId(e.target.value)}
                disabled={loadingCatalog || filteredTests.length === 0}
              >
                {filteredTests.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title} ({t.duration_minutes} хв)
                  </option>
                ))}
              </select>
            </div>
          </div>

          {activeTest && (
            <div className="alert alert-warn" style={{ background: '#eef4f0', borderColor: '#bfd3c7', color: '#1b382b' }}>
              Обрано: <strong>{activeTest.title}</strong> • Тривалість: <strong>{activeTest.duration_minutes} хв</strong> • Питань у білеті: <strong>{activeTest.question_count}</strong>
            </div>
          )}

          <div className="grid-2">
            <div className="field">
              <label htmlFor="rank-input">Військове звання</label>
              <input
                id="rank-input"
                type="text"
                placeholder="Наприклад: солдат / сержант / лейтенант"
                value={rank}
                onChange={(e) => setRank(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="group-input">Навчальна група / підрозділ *</label>
              <input
                id="group-input"
                type="text"
                placeholder="Наприклад: 101 група"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="name-input">Прізвище, ім'я та по батькові *</label>
            <input
              id="name-input"
              type="text"
              placeholder="Наприклад: Коваленко Олександр Іванович"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
          </div>

          <button type="submit" className="btn" disabled={loadingCatalog || !selectedTestId}>
            {loadingCatalog ? 'Завантаження...' : 'Почати тест'}
          </button>
        </form>
      ) : stage === 'running' && currentQuestion ? (
        <div className="card">
          <div className="quiz-header">
            <div>
              <strong>{activeTest?.title}</strong>
              <div className="muted">
                Питання {currentIdx + 1} з {questions.length} • Клавіші: 1–4 вибір, ←/→ навігація
              </div>
            </div>
            <div className={`timer ${remainingSec <= 60 ? 'warning' : ''}`}>{formattedTimer}</div>
          </div>

          <div className="question-prompt">
            {currentIdx + 1}. {currentQuestion.prompt}
          </div>

          <div>
            {currentQuestion.options.map((optText, optIdx) => {
              const isSelected = answers[currentQuestion.id] === optIdx;
              return (
                <label
                  key={optIdx}
                  className={`option-item ${isSelected ? 'selected' : ''}`}
                >
                  <input
                    type="radio"
                    name={`q_${currentQuestion.id}`}
                    checked={isSelected}
                    onChange={() => setAnswers((prev) => ({ ...prev, [currentQuestion.id]: optIdx }))}
                  />
                  <span>
                    <strong>{optIdx + 1}.</strong> {optText}
                  </span>
                </label>
              );
            })}
          </div>

          <div className="nav-row">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={currentIdx === 0}
              onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
            >
              ← Попереднє
            </button>

            {currentIdx < questions.length - 1 ? (
              <button
                type="button"
                className="btn"
                onClick={() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))}
              >
                Наступне →
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-danger"
                disabled={submitting}
                onClick={() => handleFinishQuiz(false)}
              >
                {submitting ? 'Збереження...' : 'Завершити тест'}
              </button>
            )}
          </div>

          <div className="q-grid">
            {questions.map((q, idx) => {
              const isAnswered = answers[q.id] !== undefined;
              const isCurrent = idx === currentIdx;
              return (
                <button
                  key={q.id}
                  type="button"
                  className={`q-dot ${isAnswered ? 'answered' : ''} ${isCurrent ? 'current' : ''}`}
                  onClick={() => setCurrentIdx(idx)}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="card summary-box">
          <h1>Тест завершено</h1>
          <p style={{ fontSize: '18px', margin: '6px 0' }}>
            {[lastResult?.rank, lastResult?.full_name].filter(Boolean).join(' ')} ({lastResult?.group_name})
          </p>
          <div className="grade-pill">{lastResult?.grade}</div>
          <p style={{ fontSize: '20px', margin: '10px 0' }}>
            Правильних відповідей: <strong>{lastResult?.correct_count} із {lastResult?.total_count}</strong> ({lastResult?.score_percent}%)
          </p>
          <p className="muted">
            Витрачено часу: {Math.floor((lastResult?.time_spent_seconds || 0) / 60)} хв {(lastResult?.time_spent_seconds || 0) % 60} сек
          </p>

          {Array.isArray(lastResult?.mistakes) && lastResult.mistakes.length > 0 && (
            <div style={{ marginTop: '20px' }}>
              <h3 style={{ textAlign: 'left', color: 'var(--primary)' }}>Розбір помилок</h3>
              {lastResult.mistakes.map((m, i) => (
                <div key={i} className="mistake-card">
                  <div><strong>#{m.number}. {m.prompt}</strong></div>
                  <div className="muted">Тема: {m.topic}</div>
                  <div>Ваша відповідь: {m.chosenAnswer}</div>
                  <div>Правильна відповідь: <strong>{m.correctAnswer}</strong></div>
                </div>
              ))}
            </div>
          )}

          <div style={{ marginTop: '22px', display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setStage('setup');
                setAnswers({});
              }}
            >
              Пройти ще раз
            </button>
            <button type="button" className="btn btn-secondary" onClick={loadResultsTab}>
              Відкрити вкладку «Результати»
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
