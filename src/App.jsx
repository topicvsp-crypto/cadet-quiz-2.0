import { useEffect, useState } from 'react';
import { supabase, isSupabaseConfigured } from './supabaseClient';

export default function App() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    async function loadData() {
      if (!isSupabaseConfigured || !supabase) {
        setError('Не задані VITE_SUPABASE_URL або VITE_SUPABASE_ANON_KEY.');
        setLoading(false);
        return;
      }

      const { data, error: dbError } = await supabase
        .from('questions') // Замініть на точну назву вашої таблиці в Supabase
        .select('*');

      if (dbError) {
        setError(dbError.message);
      } else {
        setItems(data || []);
      }

      setLoading(false);
    }

    loadData();
  }, []);

  if (loading) return <p>Завантаження...</p>;
  if (error) return <p>Помилка: {error}</p>;

  return (
    <div>
      <h1>Вікторина курсантів</h1>
      <p>Записів у базі: {items.length}</p>
    </div>
  );
}
