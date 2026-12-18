// 左のサイドバー（開閉とメニュー選択）
import type { Dict } from "../types";
import { MENU_ITEMS, type MenuKey } from "./menu";

interface Props {
  dict: Dict;
  open: boolean;
  onToggle: () => void;
  current: MenuKey;
  onSelect: (key: MenuKey) => void;
}

export function Sidebar({ dict, open, onToggle, current, onSelect }: Props) {
  return (
    <aside className={`${open ? "w-64" : "w-20"} bg-slate-900 text-slate-300 transition-all duration-300 flex flex-col border-r border-slate-800`}>
      <div className="flex items-center justify-between p-4 border-b border-slate-800">
        {open && (
          <div>
            <span className="font-bold text-white text-base tracking-wider block">IZUMI SERVER</span>
            <span className="text-xs text-blue-400 font-medium">{dict.hub}</span>
          </div>
        )}
        <button onClick={onToggle} title="Toggle Sidebar"
          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white focus:outline-none">
          ☰
        </button>
      </div>

      <nav className="flex-1 p-4 space-y-1 overflow-y-auto">
        {MENU_ITEMS.map((item) => (
          <button key={item.key} onClick={() => onSelect(item.key)}
            className={`w-full flex items-center space-x-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
              current === item.key
                ? "bg-blue-600 text-white shadow-md"
                : "hover:bg-slate-800 text-slate-400 hover:text-white"
            }`}>
            <span className="text-xl">{item.icon}</span>
            {open && <span>{dict[item.labelKey]}</span>}
          </button>
        ))}
      </nav>

      <div className="p-4 border-t border-slate-800 text-xs text-slate-500 text-center">
        {open && <p>{dict.engine}</p>}
      </div>
    </aside>
  );
}