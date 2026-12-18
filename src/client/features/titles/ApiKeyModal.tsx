// APIキー登録・編集モーダル
import { useState } from "react";
import type { Dict } from "../../types";
import type { ApiKeyItem } from "./ApiKeyManager";

interface ModalProps {
  dict: Dict;
  initialKey?: ApiKeyItem | null;
  onClose: () => void;
  onSave: (name: string, role: "senior" | "staff" | "user", expiry: string | null) => string | null;
}

export function ApiKeyModal({ dict, initialKey, onClose, onSave }: ModalProps) {
  const [name, setName] = useState(initialKey?.name ?? "");
  const [role, setRole] = useState<"senior" | "staff" | "user">(initialKey?.role ?? "user");
  const [expiry, setExpiry] = useState(initialKey?.expiry ?? "");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const err = onSave(name, role, expiry ? expiry : null);
    if (err) {
      setErrorMsg(err);
    } else {
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
      <div className="bg-white rounded-xl shadow-2xl max-w-md w-full p-6 space-y-6 border border-slate-200">
        <h3 className="text-xl font-bold text-slate-800">
          {initialKey ? dict.apiKeyEditModalTitle : dict.apiKeyCreateModalTitle}
        </h3>

        {errorMsg && (
          <div className="p-3 bg-red-50 text-red-700 text-sm rounded-lg border border-red-200">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-bold text-slate-700 mb-1">{dict.apiKeyName}</label>
            <input
              type="text"
              required
              placeholder="e.g. Production Mobile Client"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium text-slate-800"
            />
          </div>

          <div>
            <label className="block text-sm font-bold text-slate-700 mb-1">{dict.apiKeyRole}</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as "senior" | "staff" | "user")}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium text-slate-800 bg-white"
            >
              <option value="user">User (一般クライアント)</option>
              <option value="staff">Staff (一般スタッフ)</option>
              <option value="senior">Senior (シニアスタッフ)</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-bold text-slate-700 mb-1">{dict.apiKeyExpiry}</label>
            <input
              type="date"
              value={expiry}
              onChange={(e) => setExpiry(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium text-slate-800"
            />
            <p className="text-xs text-slate-500 mt-1">Leave empty for no expiration.</p>
          </div>

          <div className="flex justify-end space-x-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold rounded-lg text-sm transition"
            >
              {dict.apiKeyCancel}
            </button>
            <button
              type="submit"
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg text-sm transition shadow"
            >
              {dict.apiKeySave}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
