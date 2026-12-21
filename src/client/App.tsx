// アプリ本体（司令塔）。認証状態の判定と、各画面・部品の組み立てだけを行う。
// 実際の機能は layout/ と features/ 以下の各ファイルに分割している。
import { useState } from "react";
import { authClient } from "./lib/auth-client";
import { t } from "./lib/t";
import type { AccountRole, Language } from "./types";
import { AuthScreen } from "./features/auth/AuthScreen";
import { useAccounts } from "./features/accounts/useAccounts";
import { AccountsView } from "./features/accounts/AccountsView";
import { DashboardView } from "./features/dashboard/DashboardView";
import { useTitles } from "./features/titles/useTitles";
import { TitleSettingsView } from "./features/titles/TitleSettingsView";
import { AddTitleModal, DeleteTitleModal } from "./features/titles/TitleModals";
import { GlobalSettingsView } from "./features/settings/GlobalSettingsView";
import { PlayersView } from "./features/players/PlayersView";
import { MasterDataView } from "./features/master/MasterDataView";
import { SkillsView } from "./features/skills/SkillsView";
import { AssetsManagementView } from "./features/assets/AssetsManagementView";
import { Sidebar } from "./layout/Sidebar";
import { Header } from "./layout/Header";
import { UnderDevelopmentView } from "./layout/UnderDevelopmentView";
import type { MenuKey } from "./layout/menu";

export default function App() {
  const { data: session, isPending } = authClient.useSession();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [menu, setMenu] = useState<MenuKey>("dashboard");
  const [lang, setLang] = useState<Language>("en"); // 既定は英語
  const [showAddModal, setShowAddModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const dict = t[lang];

  // データ取得は App で保持し、画面を切り替えても再取得しない
  const titlesApi = useTitles(session?.user.id);
  const { accounts, updateRole } = useAccounts(session?.user.id);
  const { titles, currentTitle } = titlesApi;

  if (isPending) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-slate-900 text-slate-300">
        <p className="text-lg animate-pulse">Loading indie game platform...</p>
      </div>
    );
  }
  if (!session) return <AuthScreen />;

  // ログイン中ユーザーのロール（未設定時の既定値は要見直し: 最小権限なら "user"）
  const myRole: AccountRole = (session.user as any).role || "senior_staff";

  // 選択中のメニューに対応する画面
  const renderView = () => {
    switch (menu) {
      case "dashboard":
        return <DashboardView dict={dict} title={currentTitle} />;
      case "players":
        return <PlayersView dict={dict} titleId={currentTitle.id} titleName={currentTitle.name} myRole={myRole} />;
      case "master":
        return <MasterDataView dict={dict} titleId={currentTitle.id} titleName={currentTitle.name} myRole={myRole} />;
      case "skills":
        return <SkillsView dict={dict} titleId={currentTitle.id} titleName={currentTitle.name} myRole={myRole} />;
      case "assets":
        return <AssetsManagementView dict={dict} titleId={currentTitle.id} titleName={currentTitle.name} />;
      case "accounts":
        return <AccountsView dict={dict} accounts={accounts} myId={session.user.id} myRole={myRole} updateRole={updateRole} />;
      case "settings":
        return (
          <TitleSettingsView key={currentTitle.id} dict={dict} title={currentTitle} myRole={myRole}
            onSave={titlesApi.updateTitle} onDeleteClick={() => setShowDeleteModal(true)} />
        );
      case "global-settings":
        return <GlobalSettingsView dict={dict} lang={lang} onChange={setLang} />;
      default:
        return <UnderDevelopmentView dict={dict} menu={menu} titleName={currentTitle.name} onBack={() => setMenu("dashboard")} />;
    }
  };

  return (
    <div className="flex h-screen bg-slate-100 overflow-hidden font-sans">
      <Sidebar dict={dict} open={sidebarOpen} onToggle={() => setSidebarOpen(!sidebarOpen)} current={menu} onSelect={setMenu} />

      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <Header dict={dict} titles={titles} selectedId={currentTitle.id} onSelect={titlesApi.selectTitle}
          onAddClick={() => setShowAddModal(true)} environment={currentTitle.environment} userName={session.user.name} />
        <main className="flex-1 overflow-y-auto p-6">{renderView()}</main>
      </div>

      {showAddModal && (
        <AddTitleModal dict={dict} onClose={() => setShowAddModal(false)} onCreate={titlesApi.createTitle} />
      )}
      {showDeleteModal && (
        <DeleteTitleModal dict={dict} titleName={currentTitle.name} onClose={() => setShowDeleteModal(false)}
          onConfirm={async () => {
            const error = await titlesApi.deleteTitle();
            if (!error) setMenu("dashboard"); // 削除に成功したらダッシュボードへ戻る
            return error;
          }} />
      )}
    </div>
  );
}