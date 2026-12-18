// 未実装メニュー用の「開発中」画面
import type { Dict } from "../types";

export function UnderDevelopmentView({ dict, menu, titleName, onBack }: {
  dict: Dict;
  menu: string;
  titleName: string;
  onBack: () => void;
}) {
  return (
    <div className="bg-white p-8 rounded-xl shadow-xs border border-slate-200 text-center py-20">
      <h2 className="text-2xl font-bold text-slate-700 capitalize">{menu} — {titleName}</h2>
      <p className="text-slate-500 mt-2">{dict.underDevelopment}</p>
      <button onClick={onBack}
        className="mt-6 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition">
        {dict.backToDashboard}
      </button>
    </div>
  );
}