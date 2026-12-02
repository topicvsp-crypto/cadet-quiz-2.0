-- Таблиця тестів / занять
CREATE TABLE IF NOT EXISTS public.tests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  topic text,
  duration_minutes integer NOT NULL DEFAULT 5,
  question_count integer NOT NULL DEFAULT 15,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Таблиця питань
CREATE TABLE IF NOT EXISTS public.questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  test_id uuid NOT NULL REFERENCES public.tests(id) ON DELETE CASCADE,
  prompt text NOT NULL,
  options jsonb NOT NULL DEFAULT '[]'::jsonb,
  correct_index integer NOT NULL DEFAULT 0,
  explanation text,
  sort_order integer NOT NULL DEFAULT 1
);

-- Таблиця результатів тестування
CREATE TABLE IF NOT EXISTS public.quiz_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  test_id uuid REFERENCES public.tests(id) ON DELETE SET NULL,
  rank text,
  full_name text NOT NULL,
  group_name text NOT NULL,
  correct_count integer NOT NULL DEFAULT 0,
  total_count integer NOT NULL DEFAULT 0,
  score_percent integer NOT NULL DEFAULT 0,
  grade text NOT NULL,
  time_spent_seconds integer NOT NULL DEFAULT 0,
  topic_breakdown jsonb NOT NULL DEFAULT '{}'::jsonb,
  mistakes jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Увімкнення RLS та базові політики для анонімного/клієнтського доступу
ALTER TABLE public.tests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_results ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'tests' AND policyname = 'allow_select_tests') THEN
    CREATE POLICY "allow_select_tests" ON public.tests FOR SELECT TO anon, authenticated USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'questions' AND policyname = 'allow_select_questions') THEN
    CREATE POLICY "allow_select_questions" ON public.questions FOR SELECT TO anon, authenticated USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'quiz_results' AND policyname = 'allow_insert_quiz_results') THEN
    CREATE POLICY "allow_insert_quiz_results" ON public.quiz_results FOR INSERT TO anon, authenticated WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'quiz_results' AND policyname = 'allow_select_quiz_results') THEN
    CREATE POLICY "allow_select_quiz_results" ON public.quiz_results FOR SELECT TO anon, authenticated USING (true);
  END IF;
END $$;

-- Додавання / оновлення Заняття 5 (якщо ще не створене)
INSERT INTO public.tests (id, title, topic, duration_minutes, question_count)
VALUES (
  '28efb15a-4ad9-4b9d-928b-66f0df4ab96c',
  'Заняття 5. Порядок організації та проведення тактичних навчань',
  'Тема 3. Колективна підготовка артилерійських підрозділів',
  5,
  15
)
ON CONFLICT (id) DO UPDATE SET
  title = EXCLUDED.title,
  topic = EXCLUDED.topic,
  duration_minutes = EXCLUDED.duration_minutes,
  question_count = EXCLUDED.question_count;
