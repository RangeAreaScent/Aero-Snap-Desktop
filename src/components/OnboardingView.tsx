import iconUrl from "../assets/app-icon.png";

interface Props {
  onDismiss: () => void;
}

/// First-launch backdrop overlay. Mirrors iOS `OnboardingView.swift`
/// (concrete corpus counts, audience-targeted footer, Get Started
/// CTA) and the ICD/LOINC desktop `OnboardingView.tsx` layout.
export function OnboardingView({ onDismiss }: Props) {
  return (
    <div className="onboarding-backdrop">
      <div className="onboarding">
        <img className="onboarding__icon" src={iconUrl} alt="Aero Snap" />
        <h1 className="onboarding__title">Aero Snap</h1>
        <p className="onboarding__tagline">
          Every AD, FAR, and TCDS — offline, on the hangar floor.
        </p>

        <div className="onboarding__features">
          <FeatureRow
            icon="⌕"
            text="Search 9,400+ FAA Airworthiness Directives by AD #, Make/Model, ATA chapter, 14 CFR citation, or full text"
          />
          <FeatureRow
            icon="§"
            text="Browse 1,000+ 14 CFR sections, plus 62 TCDS and 770+ Advisory Circular index entries"
          />
          <FeatureRow
            icon="✈"
            text="One folder per tail number — applicable ADs auto-match, you tick compliance, export to PDF or CSV"
          />
          <FeatureRow
            icon="✓"
            text="100% offline. No ads, no account, no tracking."
          />
        </div>

        <p className="onboarding__footer">
          Built for A&amp;P mechanics, IAs, and aircraft owners. The
          bundled corpus is for reference; consult the controlled
          document for any compliance signoff.
        </p>

        <button className="onboarding__cta" onClick={onDismiss}>
          Get Started
        </button>
      </div>
    </div>
  );
}

function FeatureRow({ icon, text }: { icon: string; text: string }) {
  return (
    <div className="onboarding__feature">
      <span className="onboarding__feature-icon">{icon}</span>
      <span className="onboarding__feature-text">{text}</span>
    </div>
  );
}
