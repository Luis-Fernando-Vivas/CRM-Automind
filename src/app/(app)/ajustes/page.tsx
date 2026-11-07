import { ScoreSettings } from "@/components/settings/score-settings";
import { PageHeader } from "@/components/app/empty-state";

export const metadata = { title: "Ajustes" };

export default function AjustesPage() {
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Ajustes" description="Configuración del lead score y del equipo" />
      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin">
        <ScoreSettings />
      </div>
    </div>
  );
}
