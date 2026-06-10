import { useEffect, useState } from "react";
import {
  getEmergencyAds,
  listAtaChapters,
  listManufacturers,
  searchADByATA,
  searchADByMakeModel,
} from "../api";
import type { ADSummary, BrowseEntry } from "../types";
import { useListKeyNav } from "../hooks/useListKeyNav";
import { useAppData } from "../state";
import { ADDetailView } from "./ADDetailView";
import { ADRow } from "./ADRow";
import { SplitPane } from "./SplitPane";

const ATA_NAMES: Record<string, string> = {
  "00": "General",
  "05": "Time Limits / Maintenance Checks",
  "06": "Dimensions and Areas",
  "07": "Lifting and Shoring",
  "08": "Leveling and Weighing",
  "09": "Towing and Taxiing",
  "10": "Parking, Mooring, Storage",
  "11": "Placards and Markings",
  "12": "Servicing",
  "18": "Vibration and Noise",
  "20": "Standard Practices — Airframe",
  "21": "Air Conditioning",
  "22": "Auto Flight",
  "23": "Communications",
  "24": "Electrical Power",
  "25": "Equipment / Furnishings",
  "26": "Fire Protection",
  "27": "Flight Controls",
  "28": "Fuel",
  "29": "Hydraulic Power",
  "30": "Ice and Rain Protection",
  "31": "Instruments",
  "32": "Landing Gear",
  "33": "Lights",
  "34": "Navigation",
  "35": "Oxygen",
  "36": "Pneumatic",
  "37": "Vacuum / Pressure",
  "38": "Water / Waste",
  "45": "Central Maintenance System",
  "46": "Information Systems",
  "47": "Inert Gas System",
  "49": "Airborne Auxiliary Power",
  "51": "Structures — Standard Practices",
  "52": "Doors",
  "53": "Fuselage",
  "54": "Nacelles / Pylons",
  "55": "Stabilizers",
  "56": "Windows",
  "57": "Wings",
  "61": "Propellers / Propulsors",
  "62": "Main Rotor(s)",
  "63": "Main Rotor Drive(s)",
  "64": "Tail Rotor",
  "65": "Tail Rotor Drive",
  "66": "Folding Blades / Pylon",
  "67": "Rotors Flight Control",
  "71": "Power Plant",
  "72": "Engine",
  "73": "Engine Fuel and Control",
  "74": "Ignition",
  "75": "Air",
  "76": "Engine Controls",
  "77": "Engine Indicating",
  "78": "Exhaust",
  "79": "Oil",
  "80": "Starting",
  "81": "Turbines",
  "82": "Water Injection",
  "83": "Accessory Gearboxes",
  "84": "Propulsion Augmentation",
  "91": "Charts",
  "92": "Electrical Components",
};

type BrowseChip = "ata" | "make" | "emergency";

function ataLabel(key: string): string {
  const name = ATA_NAMES[key.padStart(2, "0")];
  return name ? `ATA ${key} — ${name}` : `ATA ${key}`;
}

export function BrowsePane() {
  const { isFavorite, toggleFavorite } = useAppData();
  const [chip, setChip] = useState<BrowseChip>("ata");
  const [ataEntries, setAtaEntries] = useState<BrowseEntry[]>([]);
  const [makeEntries, setMakeEntries] = useState<BrowseEntry[]>([]);
  const [emergencyAds, setEmergencyAds] = useState<ADSummary[]>([]);
  const [drillKey, setDrillKey] = useState<string | null>(null);
  const [drillAds, setDrillAds] = useState<ADSummary[]>([]);
  const [drillLoading, setDrillLoading] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    listAtaChapters().then(setAtaEntries).catch(() => {});
    listManufacturers().then(setMakeEntries).catch(() => {});
    getEmergencyAds(500).then(setEmergencyAds).catch(() => {});
  }, []);

  const visibleAds =
    drillKey !== null ? drillAds : chip === "emergency" ? emergencyAds : [];
  useListKeyNav(visibleAds, selected, setSelected);

  function switchChip(c: BrowseChip) {
    setChip(c);
    setDrillKey(null);
    setDrillAds([]);
    setSelected(null);
  }

  async function drill(key: string) {
    setDrillKey(key);
    setDrillAds([]);
    setSelected(null);
    setDrillLoading(true);
    try {
      const ads =
        chip === "ata"
          ? await searchADByATA(key, 500)
          : await searchADByMakeModel(key, 500);
      setDrillAds(ads);
    } catch {
      // leave empty
    } finally {
      setDrillLoading(false);
    }
  }

  function back() {
    setDrillKey(null);
    setDrillAds([]);
    setSelected(null);
  }

  const categories = chip === "ata" ? ataEntries : makeEntries;
  const showDrill = chip !== "emergency" && drillKey !== null;
  const showCategoryList = chip !== "emergency" && drillKey === null;

  return (
    <SplitPane
      left={
        <section className="pane">
          <header className="pane__head">
            <h1 className="pane__title">Browse</h1>
            <div className="browse-chips">
              {(["ata", "make", "emergency"] as BrowseChip[]).map((c) => (
                <button
                  key={c}
                  className={`browse-chip${chip === c ? " browse-chip--active" : ""}`}
                  onClick={() => switchChip(c)}
                >
                  {c === "ata" ? "ATA Chapter" : c === "make" ? "Make" : "Emergency"}
                </button>
              ))}
            </div>
          </header>

          {showDrill && (
            <div className="browse-drill-head">
              <button className="browse-back" onClick={back}>← Back</button>
              <span className="browse-drill-label">
                {chip === "ata" ? ataLabel(drillKey!) : drillKey}
              </span>
              <span className="browse-drill-count">
                {drillLoading ? "…" : `${drillAds.length} ADs`}
              </span>
            </div>
          )}

          {showCategoryList && (
            <div className="browse-category-list">
              {categories.length === 0 ? (
                <div className="state-msg"><p>Loading…</p></div>
              ) : (
                categories.map((entry) => (
                  <button
                    key={entry.key}
                    className="browse-category-item"
                    onClick={() => drill(entry.key)}
                  >
                    <span className="browse-category-item__label">
                      {chip === "ata" ? ataLabel(entry.key) : entry.key}
                    </span>
                    <span className="browse-category-item__count">{entry.count}</span>
                  </button>
                ))
              )}
            </div>
          )}

          {(showDrill || chip === "emergency") && (
            <div className="result-list">
              {chip === "emergency" && emergencyAds.length === 0 && (
                <div className="state-msg">
                  <p className="state-msg__title">No emergency ADs in this dataset</p>
                </div>
              )}
              {visibleAds.map((ad) => (
                <ADRow
                  key={ad.adNumber}
                  ad={ad}
                  selected={selected === ad.adNumber}
                  favorite={isFavorite(ad.adNumber)}
                  onSelect={() => setSelected(ad.adNumber)}
                  onToggleFavorite={() => toggleFavorite(ad)}
                />
              ))}
            </div>
          )}
        </section>
      }
      right={<ADDetailView adNumber={selected} />}
    />
  );
}
