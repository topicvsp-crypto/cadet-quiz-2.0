import { useEffect, useState } from 'react';
import { supabase, isSupabaseConfigured } from './supabaseClient';

function TopicQuestions({ test }) {
  const [questions, setQuestions] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    const controller = new AbortController();

    async function loadQuestions() {
      const { data, error } = await supabase
        .from('questions')
        .select('id, prompt, options')
        .eq('test_id', test.id)
        .order('sort_order', { ascending: true })
        .abortSignal(controller.signal);

      if (controller.signal.aborted) return;

      if (error) {
        setErrorMsg(error.message);
      } else {
        setQuestions(data ?? []);
      }
    }

    loadQuestions();
    return () => controller.abort();
  }, [test.id]);

  if (errorMsg) return <p role="alert">Не вдалося завантажити питання: {errorMsg}</p>;
  if (!questions) return <p className="muted" role="status">Завантаження питань...</p>;
  if (!questions.length) return <p className="muted" role="status">У цій темі ще немає питань.</p>;

  return (
    <ol className="question-list">
      {questions.map((question) => (
        <li key={question.id}>
          <h3 className="question-prompt">{question.prompt}</h3>
          {Array.isArray(question.options) && question.options.length > 0 && (
            <ul className="question-options">
              {question.options.map((option, index) => (
                <li key={index}>
                  {typeof option === 'string' ? option : (option?.text ?? String(option ?? ''))}
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ol>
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
        .select('id, title, topic_title, lesson_title')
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
