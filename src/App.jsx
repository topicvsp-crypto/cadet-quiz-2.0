import { useEffect, useState } from 'react';
import { supabase, isSupabaseConfigured } from './supabaseClient';

function normalizeOptions(rawOptions) {
  let list = rawOptions;
  if (typeof rawOptions === 'string') {
    try {
      list = JSON.parse(rawOptions);
    } catch {
      return rawOptions ? [rawOptions] : [];
    }
  }
  if (!Array.isArray(list)) return [];
  return list.map((opt) =>
    typeof opt === 'string' ? opt : (opt?.text ?? opt?.label ?? String(opt ?? ''))
  );
}

async function trySaveAttempt({ test, totalQuestions, correctCount, scorePercent, passed }) {
  if (!supabase) return;

  const payloads = [
    {
      table: 'quiz_results',
      row: {
        test_id: test.id,
        score: correctCount,
        total_questions: totalQuestions,
        percentage: scorePercent,
        passed,
      },
    },
    {
      table: 'quiz_results',
      row: {
        test_id: test.id,
        correct_answers: correctCount,
        total: totalQuestions,
      },
    },
    {
      table: 'attempts',
      row: {
        test_id: test.id,
        score: correctCount,
        total_questions: totalQuestions,
        percentage: scorePercent,
      },
    },
  ];

  for (const item of payloads) {
    const { error } = await supabase.from(item.table).insert(item.row);
    if (!error) return;
  }
}

function TopicQuestions({ test }) {
  const [questions, setQuestions] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [selectedAnswers, setSelectedAnswers] = useState({});
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setSelectedAnswers({});
    setIsSubmitted(false);
    setSavedNotice('');
    setErrorMsg('');
    setQuestions(null);

    async function loadQuestions() {
      const { data, error } = await supabase
        .from('questions')
        .select('id, prompt, options, correct_index, explanation')
        .eq('test_id', test.id)
        .order('sort_order', { ascending: true })
        .abortSignal(controller.signal);

      if (controller.signal.aborted) return;

      if (error) {
        setErrorMsg(error.message);
      } else {
        setQuestions(
          (data ?? []).map((q) => ({
            ...q,
            parsedOptions: normalizeOptions(q.options),
          }))
        );
      }
    }

    loadQuestions();
    return () => controller.abort();
  }, [test.id]);

  if (errorMsg) return <p role="alert">Не вдалося завантажити питання: {errorMsg}</p>;
  if (!questions) return <p className="muted" role="status">Завантаження питань...</p>;
  if (!questions.length) return <p className="muted" role="status">У цій темі ще немає питань.</p>;

  const totalQuestions = questions.length;
  const answeredCount = Object.keys(selectedAnswers).length;
  const correctCount = questions.reduce((acc, q) => {
    const picked = selectedAnswers[q.id];
    return picked !== undefined && Number(picked) === Number(q.correct_index) ? acc + 1 : acc;
  }, 0);
  const scorePercent = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;
  const passingScore = Number.isFinite(Number(test.passing_score)) ? Number(test.passing_score) : null;
  const isPassed = passingScore !== null ? scorePercent >= passingScore : null;

  function handleSelectOption(questionId, optionIndex) {
    if (isSubmitted) return;
    setSelectedAnswers((prev) => ({
      ...prev,
      [questionId]: optionIndex,
    }));
  }

  async function handleFinishQuiz() {
    setIsSubmitted(true);
    await trySaveAttempt({
      test,
      totalQuestions,
      correctCount,
      scorePercent,
      passed: isPassed,
    });
    setSavedNotice('Результат підраховано.');
  }

  function handleRetry() {
    setSelectedAnswers({});
    setIsSubmitted(false);
    setSavedNotice('');
  }

  return (
    <div className="quiz-runner">
      <p className="muted">
        Відповідей обрано: {answeredCount} з {totalQuestions}
        {passingScore !== null ? ` • Прохідний поріг: ${passingScore}%` : ''}
      </p>

      <ol className="question-list">
        {questions.map((question, qIndex) => {
          const pickedIndex = selectedAnswers[question.id];
          const correctIndex = Number(question.correct_index);
          const isQuestionCorrect = pickedIndex !== undefined && Number(pickedIndex) === correctIndex;

          return (
            <li key={question.id}>
              <h3 className="question-prompt">
                {qIndex + 1}. {question.prompt}
              </h3>

              {question.parsedOptions.length > 0 && (
                <ul className="question-options">
                  {question.parsedOptions.map((optionText, optIndex) => {
                    const isPicked = pickedIndex === optIndex;
                    const isRightOption = isSubmitted && optIndex === correctIndex;
                    const isWrongPicked = isSubmitted && isPicked && optIndex !== correctIndex;

                    return (
                      <li key={optIndex}>
                        <button
                          type="button"
                          disabled={isSubmitted}
                          onClick={() => handleSelectOption(question.id, optIndex)}
                          className={`option-btn${isPicked ? ' selected' : ''}${isRightOption ? ' correct' : ''}${isWrongPicked ? ' incorrect' : ''}`}
                        >
                          {optionText}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              {isSubmitted && (
                <p className="question-feedback">
                  {isQuestionCorrect ? 'Правильно.' : 'Неправильно.'}
                  {question.explanation ? ` Пояснення: ${question.explanation}` : ''}
                </p>
              )}
            </li>
          );
        })}
      </ol>

      {!isSubmitted ? (
        <div className="quiz-actions">
          <button type="button" className="tab-btn active" onClick={handleFinishQuiz}>
            Завершити тест
          </button>
        </div>
      ) : (
        <div className="quiz-summary" role="region" aria-label="Результат тесту">
          <h3>Підсумок тесту</h3>
          <p>
            Правильних відповідей: <strong>{correctCount}</strong> з <strong>{totalQuestions}</strong> ({scorePercent}%)
          </p>
          {isPassed !== null && (
            <p>
              Статус: <strong>{isPassed ? 'Складено' : 'Не складено'}</strong> (поріг {passingScore}%)
            </p>
          )}
          {savedNotice && <p className="muted">{savedNotice}</p>}
          <div className="quiz-actions">
            <button type="button" className="tab-btn active" onClick={handleRetry}>
              Пройти ще раз
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [tests, setTests] = useState([]);
  const [selectedTestId, setSelectedTestId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    async function loadTests() {
      if (!isSupabaseConfigured || !supabase) {
        setErrorMsg('Не налаштовано змінні Supabase');
        setLoading(false);
        return;
      }

      const { data, error } = await supabase
        .from('tests')
        .select('id, title, topic_title, lesson_title, passing_score')
        .order('topic_title', { ascending: true, nullsFirst: false })
        .order('lesson_title', { ascending: true, nullsFirst: false })
        .order('title', { ascending: true });

      if (error) {
        setErrorMsg(error.message);
      } else {
        setTests(data || []);
      }
      setLoading(false);
    }

    loadTests();
  }, []);

  if (loading) return <p>Завантаження тем...</p>;
  if (errorMsg) return <p>Помилка: {errorMsg}</p>;

  return (
    <main className="app-shell">
      <h1>Вікторина курсантів</h1>
      <section className="card" aria-labelledby="topics-title">
        <h2 id="topics-title">Теми тестів</h2>
        <ul className="topic-list">
          {tests.map((test) => {
            const isSelected = selectedTestId === test.id;
            const buttonId = `topic-${test.id}`;
            const panelId = `questions-${test.id}`;
            const topicTitle = test.topic_title?.trim();
            const lessonTitle = test.lesson_title?.trim();

            return (
              <li key={test.id}>
                <button
                  type="button"
                  id={buttonId}
                  className={`tab-btn topic-toggle${isSelected ? ' active' : ''}`}
                  aria-controls={panelId}
                  aria-expanded={isSelected}
                  onClick={() => setSelectedTestId(isSelected ? null : test.id)}
                >
                  <span>{test.title}</span>
                  {(topicTitle || lessonTitle) && (
                    <span className="topic-meta">
                      {topicTitle && <span>Тема: {topicTitle}</span>}
                      {lessonTitle && <span>Заняття: {lessonTitle}</span>}
                    </span>
                  )}
                </button>
                <div id={panelId} role="region" aria-labelledby={buttonId} hidden={!isSelected}>
                  {isSelected && <TopicQuestions test={test} />}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </main>
  );
}
