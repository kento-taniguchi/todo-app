"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

type Todo = {
  id: string;
  text: string;
  done: boolean;
};

const STORAGE_KEY = "todo-app:todos";
const NOTICE_MS = 4000;

// ---- ブラウザの保存領域（localStorage）とのやりとり ----
// ブラウザを閉じてもデータが残るよう、変更のたびに localStorage に保存する
const listeners = new Set<() => void>();

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("storage", onChange); // 別タブでの変更も反映
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

const getSnapshot = () => localStorage.getItem(STORAGE_KEY) ?? "[]";
const getServerSnapshot = () => null; // サーバー側ではまだ読み込めない

function saveTodos(next: Todo[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  listeners.forEach((l) => l());
}

function parseTodos(raw: string | null): Todo[] {
  if (!raw) return [];
  try {
    const data = JSON.parse(raw);
    return Array.isArray(data) ? data : [];
  } catch {
    return []; // 壊れたデータは無視して空から始める
  }
}

// ---- 画面 ----
type Notice = { message: string; undo?: Todo[] };

export default function TodoApp() {
  const raw = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const todos = useMemo(() => parseTodos(raw), [raw]);
  const loaded = raw !== null;

  const [input, setInput] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<Notice | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(
    () => () => {
      if (noticeTimer.current) clearTimeout(noticeTimer.current);
    },
    [],
  );

  // 操作のたびに画面下へ知らせを出す（落とし穴③：押しても無反応に見える）
  const notify = (n: Notice) => {
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    setNotice(n);
    noticeTimer.current = setTimeout(() => setNotice(null), NOTICE_MS);
  };

  const addTodo = (e: React.FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (!text) {
      setError("やることを入力してください");
      inputRef.current?.focus();
      return;
    }
    saveTodos([{ id: crypto.randomUUID(), text, done: false }, ...todos]);
    setInput("");
    setError("");
    notify({ message: `「${text}」を追加しました` });
    inputRef.current?.focus();
  };

  const toggleTodo = (todo: Todo) => {
    saveTodos(todos.map((t) => (t.id === todo.id ? { ...t, done: !t.done } : t)));
    notify({
      message: todo.done ? `「${todo.text}」を未完了に戻しました` : `「${todo.text}」を完了にしました`,
    });
  };

  const deleteTodo = (todo: Todo) => {
    saveTodos(todos.filter((t) => t.id !== todo.id));
    notify({ message: `「${todo.text}」を削除しました`, undo: todos });
  };

  const undoDelete = () => {
    if (!notice?.undo) return;
    saveTodos(notice.undo);
    notify({ message: "削除を取り消しました" });
  };

  const activeCount = todos.filter((t) => !t.done).length;

  return (
    <div className="w-full max-w-xl">
      <header className="mb-6">
        <h1 className="text-3xl font-bold text-slate-900 dark:text-white">ToDo リスト</h1>
        {loaded && todos.length > 0 && (
          <p className="mt-1 text-base text-slate-700 dark:text-slate-300">
            残り {activeCount} 件 ／ 全部で {todos.length} 件
          </p>
        )}
      </header>

      {/* 追加 */}
      <form onSubmit={addTodo} noValidate className="mb-6">
        <label htmlFor="new-todo" className="mb-2 block text-base font-bold text-slate-800 dark:text-slate-200">
          やること
        </label>
        <div className="flex gap-2">
          <input
            id="new-todo"
            ref={inputRef}
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              if (error) setError("");
            }}
            placeholder="例：牛乳を買う"
            maxLength={200}
            enterKeyHint="done"
            aria-invalid={!!error}
            aria-describedby={error ? "new-todo-error" : undefined}
            className={`min-h-12 flex-1 rounded-xl border-2 bg-white px-4 text-lg text-slate-900 placeholder:text-slate-500 focus:outline-none dark:bg-slate-900 dark:text-white dark:placeholder:text-slate-400 ${
              error
                ? "border-red-600 focus:border-red-600"
                : "border-slate-400 focus:border-indigo-600 dark:border-slate-500 dark:focus:border-indigo-400"
            }`}
          />
          <button
            type="submit"
            className="min-h-12 rounded-xl bg-indigo-700 px-6 text-lg font-bold text-white transition hover:bg-indigo-800 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 active:scale-95"
          >
            追加
          </button>
        </div>
        {error && (
          <p id="new-todo-error" className="mt-2 text-base font-medium text-red-700 dark:text-red-400">
            ⚠ {error}
          </p>
        )}
      </form>

      {/* 一覧 */}
      {loaded && todos.length === 0 ? (
        <div className="rounded-xl border-2 border-dashed border-slate-400 px-4 py-10 text-center text-base text-slate-700 dark:border-slate-600 dark:text-slate-300">
          <p className="text-lg font-bold">まだ ToDo がありません</p>
          <p className="mt-1">上の入力欄にやることを書いて「追加」を押してください。</p>
        </div>
      ) : (
        <ul className="space-y-2">
          {todos.map((todo) => (
            <li
              key={todo.id}
              className={`flex items-center gap-2 rounded-xl p-2 ring-1 ${
                todo.done
                  ? "bg-slate-100 ring-slate-200 dark:bg-slate-900/60 dark:ring-slate-800"
                  : "bg-white ring-slate-300 dark:bg-slate-900 dark:ring-slate-700"
              }`}
            >
              {/* 文字の部分を押しても完了を切り替えられるよう label で結ぶ */}
              <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-3 rounded-lg px-2">
                <input
                  type="checkbox"
                  checked={todo.done}
                  onChange={() => toggleTodo(todo)}
                  className="h-6 w-6 shrink-0 cursor-pointer accent-indigo-700"
                />
                <span
                  className={`text-lg break-all ${
                    todo.done ? "text-slate-600 line-through dark:text-slate-400" : "text-slate-900 dark:text-white"
                  }`}
                >
                  {todo.text}
                </span>
                {/* 色だけに頼らず、文字の札でも「完了」を示す（落とし穴⑤） */}
                {todo.done && (
                  <span className="shrink-0 rounded-full border border-green-700 px-2 py-0.5 text-sm font-bold text-green-800 dark:border-green-400 dark:text-green-300">
                    ✓ 完了
                  </span>
                )}
              </label>
              <button
                onClick={() => deleteTodo(todo)}
                aria-label={`「${todo.text}」を削除`}
                className="flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-3 text-base font-medium text-red-700 transition hover:bg-red-50 focus-visible:outline-3 focus-visible:outline-red-600 dark:text-red-400 dark:hover:bg-red-950"
              >
                <TrashIcon />
                削除
              </button>
            </li>
          ))}
        </ul>
      )}

      <p className="mt-8 text-sm text-slate-700 dark:text-slate-400">
        データはこのブラウザの中に保存されます。閉じても消えませんが、別の端末やブラウザとは共有されません。
      </p>

      {/* 操作の知らせ。読み上げソフトにも伝わるよう aria-live を付ける */}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-4 flex justify-center px-4">
        {notice && (
          <div className="pointer-events-auto flex w-full max-w-xl items-center justify-between gap-3 rounded-xl bg-slate-900 px-4 py-2 text-white shadow-lg dark:bg-white dark:text-slate-900">
            <span className="min-h-11 content-center text-base break-all">{notice.message}</span>
            {notice.undo && (
              <button
                onClick={undoDelete}
                className="min-h-11 shrink-0 rounded-lg px-3 text-base font-bold text-amber-300 underline underline-offset-4 hover:bg-white/10 dark:text-indigo-700 dark:hover:bg-slate-100"
              >
                元に戻す
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function TrashIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" />
    </svg>
  );
}
