// タイトルの新規追加モーダルと、削除確認モーダル。
// どちらも onXxx は「成功なら null、失敗ならエラーメッセージ」を返す関数を受け取る。
import { useState } from "react";
import type { Dict } from "../../types";

const CANCEL = "px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium text-sm rounded-lg transition";

/** 新規タイトル追加モーダル */
export function AddTitleModal({ dict, onClose, onCreate }: {
  dict: Dict;
  onClose: () => void;
  onCreate: (name: string) => Promise<string | null>;
}) {
  const [name, setName] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const error = await onCreate(name);
    if (error) alert(error);
    else onClose();
  };

  return (
    <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6">
        <h3 className="text-xl font-bold text-slate-800 mb-4">{dict.registerTitleModalTitle}</h3>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">{dict.titleNameLabel}</label>
            <input type="text" required value={name} onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Space Shooter 2D"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" />
          </div>
          <div className="flex justify-end space-x-3 pt-2">
            <button type="button" onClick={onClose} className={CANCEL}>{dict.cancel}</button>
            <button type="submit"
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-medium text-sm rounded-lg transition">
              {dict.createTitle}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/** 削除確認モーダル（タイトル名を入力しないと削除できない） */
export function DeleteTitleModal({ dict, titleName, onClose, onConfirm }: {
  dict: Dict;
  titleName: string;
  onClose: () => void;
  onConfirm: () => Promise<string | null>;
}) {
  const [input, setInput] = useState("");

  const handleDelete = async () => {
    if (input !== titleName) return;
    const error = await onConfirm();
    if (error) alert(error);
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4 border border-red-200">
        <h3 className="text-xl font-bold text-red-600">{dict.deleteConfirmModalTitle}</h3>
        <p className="text-sm text-slate-600 leading-relaxed">
          {dict.deleteConfirmPrompt} <br />
          <strong className="text-slate-900 font-mono bg-slate-100 px-1.5 py-0.5 rounded">{titleName}</strong>
        </p>
        <input type="text" value={input} onChange={(e) => setInput(e.target.value)} placeholder={titleName}
          className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500 font-medium text-slate-800" />
        <div className="flex justify-end space-x-3 pt-2">
          <button type="button" onClick={onClose} className={CANCEL}>{dict.cancel}</button>
          <button type="button" disabled={input !== titleName} onClick={handleDelete}
            className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-semibold text-sm rounded-lg transition disabled:opacity-40 disabled:cursor-not-allowed shadow">
            {dict.deleteAction}
          </button>
        </div>
      </div>
    </div>
  );
}