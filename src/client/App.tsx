// アプリ本体（司令塔）。認証状態の判定と、各画面・部品の組み立てだけを行う。
import { useState, useEffect } from "react";
import { authClient } from "./lib/auth-client";
import { t } from "./lib/t";
import type { AccountRole, Language, AppConfig } from "./types";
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
import { GroupManagementView } from "./features/groups/GroupManagementView";
import { AssetsManagementView } from "./features/assets/AssetsManagementView";
import { LevelDesignView } from "./features/level/LevelDesignView";
import { BundleView } from "./features/bundle/BundleView";
import { SupportView } from "./features/support/SupportView";
import { EventsView } from "./features/events/EventsView";
import { AnalyticsView } from "./features/analytics/AnalyticsView";
import { LeaderboardView } from "./features/leaderboard/LeaderboardView";
import { GachaView } from "./features/gacha/GachaView";
import { EconomyView } from "./features/economy/EconomyView";
import { Sidebar } from "./layout/Sidebar";
import { Header } from "./layout/Header";
import { UnderDevelopmentView } from "./layout/UnderDevelopmentView";
import type { MenuKey } from "./layout/menu";

const DEFAULT_CONFIG: AppConfig = {
  assetsEnabled: false,
  r2PublicBucket: "",
};

export default function App() {
  const { data: session, isPending } = authClient.useSession();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [menu, setMenu] = useState<MenuKey>("dashboard");
  
  // 言語設定はローカルストレージから読み込み・保存
  const [lang, setLang] = useState<Language>(() => {
    const saved = localStorage.getItem("izumi_lang");
    return saved === "ja" || saved === "en" ? saved : "en";
  });

  const handleLanguageChange = (newLang: Language) => {
    setLang(newLang);
    localStorage.setItem("izumi_lang", newLang);
  };

  // アセット設定は wrangler.jsonc (サーバー設定) から取得する
  const [appConfig, setAppConfig] = useState<AppConfig>(DEFAULT_CONFIG);


  useEffect(() => {
    if (!session?.user?.id) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/admin/config");
        const data = (await res.json()) as { success?: boolean; config?: AppConfig };
        if (!cancelled && res.ok && data.success && data.config) {
          setAppConfig(data.config);
        }
      } catch {
        // 設定取得に失敗した場合は既定値（無効）のまま
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [session?.user?.id]);

  // R2が無効化された状態で assets 画面にいる場合は dashboard へ戻す
  useEffect(() => {
    if (!appConfig.assetsEnabled && menu === "assets") {
      setMenu("dashboard");
    }
  }, [appConfig.assetsEnabled, menu]);

  const [showAddModal, setShowAddModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const dict = t[lang];

  // データ取得は App で保持し、画面を切り替えても再取得しない
  const titlesApi = useTitles(session?.user.id);
  const { accounts, updateRole, softDeleteAccount, restoreAccount, hardDeleteAccount } = useAccounts(session?.user.id);
  const { titles, currentTitle } = titlesApi;

  if (isPending) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-slate-900 text-slate-300">
        <p className="text-lg animate-pulse">Loading indie game platform...</p>
      </div>
    );
  }
  if (!session) return <AuthScreen />;

  // ログイン中ユーザーのロール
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
      case "level":
        return <LevelDesignView dict={dict} titleId={currentTitle.id} titleName={currentTitle.name} myRole={myRole} />;
      case "bundle":
        return <BundleView dict={dict} titleId={currentTitle.id} titleName={currentTitle.name} myRole={myRole} />;
      case "skills":
        return <SkillsView dict={dict} titleId={currentTitle.id} titleName={currentTitle.name} myRole={myRole} />;
      case "group":
        return <GroupManagementView dict={dict} titleId={currentTitle.id} titleName={currentTitle.name} />;
      case "assets":
        return appConfig.assetsEnabled ? (
          <AssetsManagementView dict={dict} titleId={currentTitle.id} titleName={currentTitle.name} />
        ) : (
          <div className="p-8 bg-white rounded-2xl shadow-xs border border-slate-200 text-center space-y-4">
            <span className="text-4xl">🔒</span>
            <h2 className="text-xl font-bold text-slate-800">Asset Storage is Disabled</h2>
            <p className="text-sm text-slate-500 max-w-md mx-auto">
              Asset management is disabled. Enable it in <code className="bg-slate-100 px-1 py-0.5 rounded font-mono">wrangler.jsonc</code> by setting <code className="bg-slate-100 px-1 py-0.5 rounded font-mono">ASSETS_ENABLED</code> to <code className="bg-slate-100 px-1 py-0.5 rounded font-mono">"true"</code>.
            </p>
          </div>
        );
      case "accounts":
        return (
          <AccountsView
            dict={dict}
            accounts={accounts}
            myId={session.user.id}
            myRole={myRole}
            updateRole={updateRole}
            softDeleteAccount={softDeleteAccount}
            restoreAccount={restoreAccount}
            hardDeleteAccount={hardDeleteAccount}
          />
        );
      case "settings":
        return (
          <TitleSettingsView key={currentTitle.id} dict={dict} title={currentTitle} myRole={myRole}
            onSave={titlesApi.updateTitle} onDeleteClick={() => setShowDeleteModal(true)} />
        );
      case "global-settings":
        return (
          <GlobalSettingsView
            dict={dict}
            lang={lang}
            onLanguageChange={handleLanguageChange}
            assetsEnabled={appConfig.assetsEnabled}
            r2PublicBucket={appConfig.r2PublicBucket}
          />
        );
      case "support":
        return <SupportView dict={dict} titleId={currentTitle.id} titleName={currentTitle.name} myUserId={session.user.id} onOpenPlayer={() => setMenu("players")} />;
      case "events":
        return <EventsView dict={dict} titleId={currentTitle.id} titleName={currentTitle.name} />;
      case "analytics":
        return <AnalyticsView dict={dict} titleId={currentTitle.id} titleName={currentTitle.name} />;
      case "leaderboard":
        return <LeaderboardView dict={dict} titleId={currentTitle.id} titleName={currentTitle.name} myRole={myRole} />;
      case "lottery":
        return <GachaView dict={dict} titleId={currentTitle.id} titleName={currentTitle.name} />;
      case "economy":
        return <EconomyView dict={dict} titleId={currentTitle.id} titleName={currentTitle.name} />;
      default:
        return <UnderDevelopmentView dict={dict} menu={menu} titleName={currentTitle.name} onBack={() => setMenu("dashboard")} />;
    }
  };

  return (
    <div className="flex h-screen bg-slate-100 overflow-hidden font-sans">
      <Sidebar
        dict={dict}
        open={sidebarOpen}
        onToggle={() => setSidebarOpen(!sidebarOpen)}
        current={menu}
        onSelect={setMenu}
        isUseR2={appConfig.assetsEnabled}
      />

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
            if (!error) setMenu("dashboard");
            return error;
          }} />
      )}
    </div>
  );
}
