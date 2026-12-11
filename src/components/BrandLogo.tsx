import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  G,
  Line,
  LinearGradient as SvgGradient,
  Path,
  Polygon,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';

export type BrandAssetKind = 'stock' | 'crypto';

interface BrandLogoProps {
  readonly id: string;
  readonly kind: BrandAssetKind;
  readonly size?: number;
  readonly fallbackColor?: string;
  readonly fallbackLabel?: string;
}

/**
 * 100% original geometric vector identities for Capital Boss's fictional public
 * corporations and digital assets. Persistent asset IDs remain unchanged so
 * existing player portfolios stay seamlessly compatible across updates.
 */
function renderStockGraphic(id: string, fallbackColor: string, fallbackLabel: string): React.ReactElement {
  switch (id) {
    // Telora Networks (TLRA) — Telecom signal node & concentric broadcast arcs
    case 'add':
      return (
        <>
          <Defs>
            <SvgGradient id="tlraBg" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor="#0F766E" />
              <Stop offset="1" stopColor="#134E4A" />
            </SvgGradient>
          </Defs>
          <Rect x="6" y="6" width="52" height="52" rx="14" fill="url(#tlraBg)" stroke="#2DD4BF" strokeWidth="1.4" />
          <Path d="M18 39 A18 18 0 0 1 46 39" fill="none" stroke="#99F6E4" strokeWidth="2.8" strokeLinecap="round" />
          <Path d="M23 39 A11.5 11.5 0 0 1 41 39" fill="none" stroke="#5EEAD4" strokeWidth="2.8" strokeLinecap="round" />
          <Circle cx="32" cy="40" r="4.5" fill="#F0FDFA" />
          <Line x1="32" y1="44.5" x2="32" y2="50" stroke="#F0FDFA" strokeWidth="2.8" strokeLinecap="round" />
        </>
      );

    // Kinetix Athletics (KNTX) — Twin angular kinetic speed chevrons in volt lime on obsidian
    case 'naek':
      return (
        <>
          <Rect x="6" y="6" width="52" height="52" rx="14" fill="#18181B" stroke="#84CC16" strokeWidth="1.5" />
          <Polygon points="17,19 27,19 35,32 27,45 17,45 25,32" fill="#A3E635" />
          <Polygon points="31,19 41,19 49,32 41,45 31,45 39,32" fill="#ECFCCB" />
        </>
      );

    // Valmont Motors (VLMT) — Architectural twin-pillar crest in slate & warm gold
    case 'renolt':
      return (
        <>
          <Rect x="6" y="6" width="52" height="52" rx="14" fill="#1E293B" stroke="#F59E0B" strokeWidth="1.4" />
          <Polygon points="17,18 25,18 32,37 39,18 47,18 36,47 28,47" fill="#FBBF24" />
          <Rect x="22" y="49" width="20" height="2.6" rx="1.3" fill="#94A3B8" />
        </>
      );

    // Seora Mobility (SORA) — Horizon road ribbon & rising solar disc
    case 'hendaji':
      return (
        <>
          <Defs>
            <SvgGradient id="soraBg" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#1E3A8A" />
              <Stop offset="1" stopColor="#0C4A6E" />
            </SvgGradient>
          </Defs>
          <Rect x="6" y="6" width="52" height="52" rx="14" fill="url(#soraBg)" stroke="#38BDF8" strokeWidth="1.4" />
          <Circle cx="32" cy="24" r="7.5" fill="#7DD3FC" />
          <Path d="M14 45 C22 33 42 33 50 45" fill="none" stroke="#E0F2FE" strokeWidth="3.6" strokeLinecap="round" />
          <Path d="M22 48 C27 41 37 41 42 48" fill="none" stroke="#38BDF8" strokeWidth="2.4" strokeLinecap="round" />
        </>
      );

    // Kuroda Automotive (KRDA) — Crimson precision rotor / compass ring
    case 'toyoda':
      return (
        <>
          <Rect x="6" y="6" width="52" height="52" rx="14" fill="#4C0519" stroke="#FB7185" strokeWidth="1.4" />
          <Circle cx="32" cy="32" r="15" fill="none" stroke="#F43F5E" strokeWidth="3" />
          <Polygon points="32,14 36,28 50,32 36,36 32,50 28,36 14,32 28,28" fill="#FFF1F2" />
          <Circle cx="32" cy="32" r="4" fill="#881337" />
        </>
      );

    // Aurelia Coachworks (AURL) — Luxury octagonal gold shield & crown bar
    case 'marcedes':
      return (
        <>
          <Rect x="6" y="6" width="52" height="52" rx="14" fill="#1C1917" stroke="#EAB308" strokeWidth="1.5" />
          <Polygon
            points="32,14 46,21 44,39 32,50 20,39 18,21"
            fill="none"
            stroke="#FACC15"
            strokeWidth="2.6"
          />
          <Polygon points="24,35 27,24 32,30 37,24 40,35" fill="#FEF08A" />
          <Rect x="24" y="37" width="16" height="2.8" rx="1.4" fill="#EAB308" />
        </>
      );

    // Nordwerk Dynamics (NWDK) — Precision twin-blade turbine hexagon
    case 'dmw':
      return (
        <>
          <Rect x="6" y="6" width="52" height="52" rx="14" fill="#172554" stroke="#60A5FA" strokeWidth="1.4" />
          <Polygon points="32,13 48,22.5 48,41.5 32,51 16,41.5 16,22.5" fill="none" stroke="#93C5FD" strokeWidth="2.4" />
          <Polygon points="23,41 23,23 28,23 36,35 36,23 41,23 41,41 36,41 28,29 28,41" fill="#EFF6FF" />
        </>
      );

    // Ironbridge Motors (IRBG) — Steel suspension truss arch
    case 'fort':
      return (
        <>
          <Rect x="6" y="6" width="52" height="52" rx="14" fill="#0C4A6E" stroke="#38BDF8" strokeWidth="1.4" />
          <Path d="M14 42 H50" stroke="#E0F2FE" strokeWidth="3.2" strokeLinecap="round" />
          <Path d="M16 42 C21 22 43 22 48 42" fill="none" stroke="#7DD3FC" strokeWidth="3.2" />
          <Line x1="25" y1="27" x2="25" y2="42" stroke="#E0F2FE" strokeWidth="2.4" />
          <Line x1="39" y1="27" x2="39" y2="42" stroke="#E0F2FE" strokeWidth="2.4" />
          <Line x1="32" y1="24" x2="32" y2="42" stroke="#38BDF8" strokeWidth="2" />
        </>
      );

    // Bergman Auto Group (BRGM) — Twin alpine peaks in emerald
    case 'volgswagon':
      return (
        <>
          <Rect x="6" y="6" width="52" height="52" rx="14" fill="#064E3B" stroke="#34D399" strokeWidth="1.4" />
          <Polygon points="14,45 27,20 36,36 42,26 50,45" fill="#A7F3D0" />
          <Polygon points="27,20 33,31 27,29 22,32" fill="#ECFDF5" />
        </>
      );

    // Helios Energy Corp (HLOS) — Solar-flare geometric hexagon
    case 'xoml':
      return (
        <>
          <Defs>
            <SvgGradient id="hlosGrad" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor="#DC2626" />
              <Stop offset="1" stopColor="#991B1B" />
            </SvgGradient>
          </Defs>
          <Rect x="6" y="6" width="52" height="52" rx="14" fill="url(#hlosGrad)" stroke="#FCA5A5" strokeWidth="1.4" />
          <Circle cx="32" cy="32" r="9" fill="#FEF08A" />
          <G stroke="#FDE047" strokeWidth="2.8" strokeLinecap="round">
            <Line x1="32" y1="14" x2="32" y2="19" />
            <Line x1="32" y1="45" x2="32" y2="50" />
            <Line x1="14" y1="32" x2="19" y2="32" />
            <Line x1="45" y1="32" x2="50" y2="32" />
            <Line x1="19" y1="19" x2="23" y2="23" />
            <Line x1="41" y1="41" x2="45" y2="45" />
            <Line x1="45" y1="19" x2="41" y2="23" />
            <Line x1="23" y1="41" x2="19" y2="45" />
          </G>
        </>
      );

    // Stratos Telecom (STRT) — Orbital satellite ring & vertical uplink beam
    case 'vznx':
      return (
        <>
          <Rect x="6" y="6" width="52" height="52" rx="14" fill="#3B0764" stroke="#A855F7" strokeWidth="1.5" />
          <Circle cx="32" cy="32" r="14" fill="none" stroke="#C084FC" strokeWidth="2.6" strokeDasharray="18 8" />
          <Polygon points="32,16 39,34 32,30 25,34" fill="#F5F3FF" />
          <Circle cx="32" cy="39" r="3.5" fill="#E879F9" />
        </>
      );

    // Solis Beverages (SOLS) — Citrus horizon & effervescent bubbles
    case 'koko':
      return (
        <>
          <Defs>
            <SvgGradient id="solsGrad" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor="#EA580C" />
              <Stop offset="1" stopColor="#C2410C" />
            </SvgGradient>
          </Defs>
          <Rect x="6" y="6" width="52" height="52" rx="14" fill="url(#solsGrad)" stroke="#FDBA74" strokeWidth="1.4" />
          <Path d="M16 36 A16 16 0 0 1 48 36 Z" fill="#FEF3C7" />
          <Circle cx="24" cy="44" r="2.6" fill="#FFEDD5" />
          <Circle cx="33" cy="46" r="3.2" fill="#FEF3C7" />
          <Circle cx="42" cy="43" r="2.2" fill="#FED7AA" />
        </>
      );

    // Vireon BioLabs (VRON) — Molecular hex bond & bio-core
    case 'jjph':
      return (
        <>
          <Rect x="6" y="6" width="52" height="52" rx="14" fill="#082F49" stroke="#38BDF8" strokeWidth="1.4" />
          <Line x1="22" y1="22" x2="32" y2="32" stroke="#7DD3FC" strokeWidth="2.8" />
          <Line x1="42" y1="22" x2="32" y2="32" stroke="#7DD3FC" strokeWidth="2.8" />
          <Line x1="32" y1="32" x2="32" y2="46" stroke="#34D399" strokeWidth="2.8" />
          <Circle cx="22" cy="21" r="4.5" fill="#38BDF8" />
          <Circle cx="42" cy="21" r="4.5" fill="#34D399" />
          <Circle cx="32" cy="32" r="5.5" fill="#F0F9FF" />
          <Circle cx="32" cy="46" r="4.2" fill="#34D399" />
        </>
      );

    // Meridian Bancorp (MRDN) — Ascending vault ledger pillars
    case 'bnva':
      return (
        <>
          <Rect x="6" y="6" width="52" height="52" rx="14" fill="#172554" stroke="#60A5FA" strokeWidth="1.4" />
          <Rect x="16" y="34" width="6.5" height="12" rx="2" fill="#93C5FD" />
          <Rect x="25.5" y="26" width="6.5" height="20" rx="2" fill="#DBEAFE" />
          <Rect x="35" y="18" width="6.5" height="28" rx="2" fill="#FBBF24" />
          <Rect x="15" y="48" width="34" height="2.4" rx="1.2" fill="#60A5FA" />
        </>
      );

    // Onyx Consumer Tech (ONYX) — Isometric obsidian prism cube
    case 'aple':
      return (
        <>
          <Rect x="6" y="6" width="52" height="52" rx="14" fill="#111827" stroke="#94A3B8" strokeWidth="1.4" />
          <Polygon points="32,14 48,23 32,32 16,23" fill="#F8FAFC" />
          <Polygon points="16,23 32,32 32,50 16,41" fill="#64748B" />
          <Polygon points="48,23 32,32 32,50 48,41" fill="#CBD5E1" />
        </>
      );

    // Cortex Silicon (CRTX) — Neural processor microchip die & pins
    case 'nvdax':
      return (
        <>
          <Rect x="6" y="6" width="52" height="52" rx="14" fill="#064E3B" stroke="#10B981" strokeWidth="1.5" />
          <Rect x="20" y="20" width="24" height="24" rx="5" fill="#10B981" stroke="#ECFDF5" strokeWidth="2.2" />
          <Rect x="26.5" y="26.5" width="11" height="11" rx="2.5" fill="#ECFDF5" />
          <G stroke="#6EE7B7" strokeWidth="2.4" strokeLinecap="round">
            <Line x1="26" y1="14" x2="26" y2="19" />
            <Line x1="38" y1="14" x2="38" y2="19" />
            <Line x1="26" y1="45" x2="26" y2="50" />
            <Line x1="38" y1="45" x2="38" y2="50" />
            <Line x1="14" y1="26" x2="19" y2="26" />
            <Line x1="14" y1="38" x2="19" y2="38" />
            <Line x1="45" y1="26" x2="50" y2="26" />
            <Line x1="45" y1="38" x2="50" y2="38" />
          </G>
        </>
      );

    // Voltara Electric (VLTR) — High-voltage geometric charge bolt in electric indigo
    case 'tslo':
      return (
        <>
          <Rect x="6" y="6" width="52" height="52" rx="14" fill="#312E81" stroke="#818CF8" strokeWidth="1.5" />
          <Polygon points="35,13 19,34 31,34 28,51 45,29 33,29" fill="#FACC15" />
        </>
      );

    // OmniCart Global (OMNI) — Isometric logistics diamond-parcel badge
    case 'amznx':
      return (
        <>
          <Rect x="6" y="6" width="52" height="52" rx="14" fill="#1E293B" stroke="#F59E0B" strokeWidth="1.5" />
          <Circle cx="32" cy="32" r="15" fill="none" stroke="#F59E0B" strokeWidth="3.2" />
          <Polygon points="32,20 43,32 32,44 21,32" fill="#FEF3C7" />
          <Circle cx="32" cy="32" r="4" fill="#D97706" />
        </>
      );

    default:
      return (
        <>
          <Rect x="6" y="6" width="52" height="52" rx="14" fill={fallbackColor} />
          <SvgText x="32" y="37" textAnchor="middle" fill="#FFFFFF" fontSize="14" fontWeight="800">
            {fallbackLabel.slice(0, 3).toUpperCase()}
          </SvgText>
        </>
      );
  }
}

function renderCryptoGraphic(id: string, fallbackColor: string, fallbackLabel: string): React.ReactElement {
  switch (id) {
    // Aurum Ledger (AURX) — Octagonal gold vault coin with faceted A emblem
    case 'btcx':
      return (
        <>
          <Circle cx="32" cy="32" r="26" fill="#B45309" stroke="#FCD34D" strokeWidth="1.6" />
          <Polygon points="32,14 45,21 45,43 32,50 19,43 19,21" fill="none" stroke="#FDE68A" strokeWidth="2.2" />
          <Polygon points="32,20 41,42 36,42 32,31 28,42 23,42" fill="#FFFBEB" />
          <Rect x="27" y="34" width="10" height="2.6" rx="1.3" fill="#FCD34D" />
        </>
      );

    // Nexa Protocol (NEXA) — Interlocking hexagonal nodes
    case 'ethx':
      return (
        <>
          <Circle cx="32" cy="32" r="26" fill="#3730A3" stroke="#A5B4FC" strokeWidth="1.5" />
          <Polygon points="26,18 35,23 35,34 26,39 17,34 17,23" fill="none" stroke="#E0E7FF" strokeWidth="2.8" />
          <Polygon points="38,25 47,30 47,41 38,46 29,41 29,30" fill="none" stroke="#818CF8" strokeWidth="2.8" />
        </>
      );

    // Helix Chain (HLXC) — Twin orbital wave ribbons
    case 'solx':
      return (
        <>
          <Circle cx="32" cy="32" r="26" fill="#0F172A" stroke="#2DD4BF" strokeWidth="1.5" />
          <Path d="M16 26 C24 14 40 38 48 26" fill="none" stroke="#2DD4BF" strokeWidth="3.6" strokeLinecap="round" />
          <Path d="M16 38 C24 26 40 50 48 38" fill="none" stroke="#A78BFA" strokeWidth="3.6" strokeLinecap="round" />
        </>
      );

    // Veritas Network (VRTS) — Precision 4-point compass diamond
    case 'adax':
      return (
        <>
          <Circle cx="32" cy="32" r="26" fill="#1D4ED8" stroke="#93C5FD" strokeWidth="1.5" />
          <Polygon points="32,14 37,27 50,32 37,37 32,50 27,37 14,32 27,27" fill="#EFF6FF" />
          <Circle cx="32" cy="32" r="4.5" fill="#1D4ED8" />
        </>
      );

    // Synapse Relay (SYNP) — Connected triad bridge
    case 'dotx':
      return (
        <>
          <Circle cx="32" cy="32" r="26" fill="#9D174D" stroke="#F472B6" strokeWidth="1.5" />
          <Line x1="32" y1="19" x2="21" y2="41" stroke="#FBCFE8" strokeWidth="2.8" />
          <Line x1="32" y1="19" x2="43" y2="41" stroke="#FBCFE8" strokeWidth="2.8" />
          <Line x1="21" y1="41" x2="43" y2="41" stroke="#F472B6" strokeWidth="2.8" />
          <Circle cx="32" cy="19" r="4.8" fill="#FFFFFF" />
          <Circle cx="21" cy="41" r="4.8" fill="#FFFFFF" />
          <Circle cx="43" cy="41" r="4.8" fill="#FFFFFF" />
        </>
      );

    // Paws Token (PAWS) — Minimalist geometric emblem
    case 'dogx':
      return (
        <>
          <Circle cx="32" cy="32" r="26" fill="#C2410C" stroke="#FDBA74" strokeWidth="1.5" />
          <Circle cx="22" cy="26" r="3.6" fill="#FFF7ED" />
          <Circle cx="29" cy="20" r="3.6" fill="#FFF7ED" />
          <Circle cx="38" cy="21" r="3.6" fill="#FFF7ED" />
          <Circle cx="43" cy="28" r="3.4" fill="#FFF7ED" />
          <Path d="M23 39 C23 32 41 32 41 39 C41 44 37 46 32 45 C27 46 23 44 23 39 Z" fill="#FED7AA" />
        </>
      );

    // Glacier Mesh (GLCR) — Crystalline frost hexagon
    case 'avax':
      return (
        <>
          <Circle cx="32" cy="32" r="26" fill="#991B1B" stroke="#FCA5A5" strokeWidth="1.5" />
          <Polygon points="32,14 47,23 47,41 32,50 17,41 17,23" fill="none" stroke="#FEE2E2" strokeWidth="2.6" />
          <Polygon points="32,22 40,27 40,37 32,42 24,37 24,27" fill="#FECACA" />
        </>
      );

    // Quicksilver Pay (QSLV) — Dual velocity arrows
    case 'ltcx':
      return (
        <>
          <Circle cx="32" cy="32" r="26" fill="#334155" stroke="#CBD5E1" strokeWidth="1.5" />
          <Path d="M18 26 H41 L35 20" fill="none" stroke="#F8FAFC" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
          <Path d="M46 38 H23 L29 44" fill="none" stroke="#94A3B8" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
        </>
      );

    default:
      return (
        <>
          <Circle cx="32" cy="32" r="26" fill={fallbackColor} />
          <SvgText x="32" y="37" textAnchor="middle" fill="#FFFFFF" fontSize="13" fontWeight="800">
            {fallbackLabel.slice(0, 3).toUpperCase()}
          </SvgText>
        </>
      );
  }
}

function BrandLogoBase({
  id,
  kind,
  size = 44,
  fallbackColor = '#2563EB',
  fallbackLabel = 'CB',
}: BrandLogoProps) {
  return (
    <View style={[styles.wrapper, { width: size, height: size }]}>
      <Svg width={size} height={size} viewBox="0 0 64 64">
        {kind === 'stock'
          ? renderStockGraphic(id, fallbackColor, fallbackLabel)
          : renderCryptoGraphic(id, fallbackColor, fallbackLabel)}
      </Svg>
    </View>
  );
}

export const BrandLogo = React.memo(BrandLogoBase);

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
