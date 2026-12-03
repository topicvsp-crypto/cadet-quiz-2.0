import { useEffect, useState } from 'react';
import { supabase, isSupabaseConfigured } from './supabaseClient';

export default function App() {
  const [tests, setTests] = useState([]);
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
        .select('*');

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
    <main>
      <h1>Вікторина курсантів</h1>
      <h2>Теми тестів</h2>
      <ul>
        {tests.map((test, index) => (
          <li key={test.id ?? index}>
            {test.title ?? test.name ?? `Тема #${index + 1}`}
          </li>
        ))}
      </ul>
    </main>
  );
}
