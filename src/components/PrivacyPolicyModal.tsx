import { UI } from "@sx-group/design-system";
import policy from "../../PRIVACY.md?raw";

export function PrivacyPolicyModal({ onClose }: { onClose: () => void }) {
  return <UI.Dialog label="Политика конфиденциальности SXUni" onClose={onClose}>
    <section className="sx-surface space-y-3 p-4">
      <pre className="sx-legal-text" tabIndex={0}>{policy}</pre>
      <UI.Button onClick={onClose}>Закрыть</UI.Button>
    </section>
  </UI.Dialog>;
}
