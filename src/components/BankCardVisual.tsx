import { LinearGradient } from 'expo-linear-gradient';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  G,
  Line,
  LinearGradient as SvgGradient,
  Path,
  Polygon,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';

import type { BankCardSpec } from '@/config/cards';
import type { MoneyString } from '@/engine';
import { colors, financialStyles, fontFamilies, radii, shadows, spacing, typography } from '@/theme';
import { formatMoney } from '@/utils/format';

export type BankCardVariant = 'earnings' | 'showcase';

/** Authentic metallic vector EMV chip tinted to each card tier's precious metal. */
const EmvChipSvg = memo(function EmvChipSvg({
  idPrefix,
  chipColors,
}: {
  readonly idPrefix: string;
  readonly chipColors: readonly [string, string];
}) {
  const gradId = `chip_${idPrefix}`;
  return (
    <Svg width={28} height={20} viewBox="0 0 28 20">
      <Defs>
        <SvgGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={chipColors[0]} />
          <Stop offset="0.52" stopColor="#FFFFFF" stopOpacity="0.88" />
          <Stop offset="1" stopColor={chipColors[1]} />
        </SvgGradient>
      </Defs>
      <Rect
        x="0.75"
        y="0.75"
        width="26.5"
        height="18.5"
        rx="4"
        fill={`url(#${gradId})`}
        stroke="rgba(0,0,0,0.35)"
        strokeWidth="1"
      />
      <Line x1="9.5" y1="1.2" x2="9.5" y2="18.8" stroke="rgba(0,0,0,0.34)" strokeWidth="0.9" />
      <Line x1="18.5" y1="1.2" x2="18.5" y2="18.8" stroke="rgba(0,0,0,0.34)" strokeWidth="0.9" />
      <Line x1="1.2" y1="7" x2="9.5" y2="7" stroke="rgba(0,0,0,0.34)" strokeWidth="0.9" />
      <Line x1="1.2" y1="13" x2="9.5" y2="13" stroke="rgba(0,0,0,0.34)" strokeWidth="0.9" />
      <Line x1="18.5" y1="7" x2="26.8" y2="7" stroke="rgba(0,0,0,0.34)" strokeWidth="0.9" />
      <Line x1="18.5" y1="13" x2="26.8" y2="13" stroke="rgba(0,0,0,0.34)" strokeWidth="0.9" />
      <Rect
        x="10.8"
        y="5.6"
        width="6.4"
        height="8.8"
        rx="1.6"
        fill="none"
        stroke="rgba(0,0,0,0.28)"
        strokeWidth="0.85"
      />
    </Svg>
  );
});

/** Discreet contactless NFC waves. */
const ContactlessSvg = memo(function ContactlessSvg({ color }: { readonly color: string }) {
  return (
    <Svg width={14} height={14} viewBox="0 0 16 16">
      <Path
        d="M4.2 5.4 A4.2 4.2 0 0 1 4.2 10.6"
        fill="none"
        stroke={color}
        strokeWidth="1.35"
        strokeLinecap="round"
        opacity={0.7}
      />
      <Path
        d="M7.1 3.7 A6.8 6.8 0 0 1 7.1 12.3"
        fill="none"
        stroke={color}
        strokeWidth="1.35"
        strokeLinecap="round"
        opacity={0.82}
      />
      <Path
        d="M10.1 2.1 A9.5 9.5 0 0 1 10.1 13.9"
        fill="none"
        stroke={color}
        strokeWidth="1.35"
        strokeLinecap="round"
        opacity={0.95}
      />
    </Svg>
  );
});

/**
 * Handcrafted luxury surface artwork unique to each of Capital Boss's 11 bank cards.
 * Memoized strictly on card.id + idPrefix so balance ticks never re-render the vector surface.
 */
const LuxuryCardArtwork = memo(function LuxuryCardArtwork({
  card,
  idPrefix,
}: {
  readonly card: BankCardSpec;
  readonly idPrefix: string;
}) {
  const sheenId = `sheen_${idPrefix}`;
  const glowId = `glow_${idPrefix}`;
  const ribbonId = `ribbon_${idPrefix}`;
  const prismId = `prism_${idPrefix}`;

  const renderTierComposition = () => {
    switch (card.id) {
      case 'base':
        // Matte Carbon Starter: subtle machined diagonal micro-grooves & chamfer corner
        return (
          <G>
            <Path d="M180 0 L320 0 L320 156 L112 156 Z" fill="#FFFFFF" opacity={0.025} />
            {[0, 14, 28, 42, 56, 70, 84].map((offset) => (
              <Line
                key={offset}
                x1={196 + offset}
                y1="0"
                x2={124 + offset}
                y2="156"
                stroke="#FFFFFF"
                strokeOpacity={0.04}
                strokeWidth="1"
              />
            ))}
            <Path
              d="M276 16 L304 16 L304 44"
              fill="none"
              stroke={card.sheenColor}
              strokeOpacity={0.22}
              strokeWidth="1.2"
            />
          </G>
        );

      case 'silver':
        // Brushed Titanium & Satin Silver: sweeping liquid-metal bands & brushed grain
        return (
          <G>
            <Path
              d="M0 106 C76 54 176 128 320 34 L320 96 C206 154 102 98 0 144 Z"
              fill={`url(#${ribbonId})`}
              opacity={0.55}
            />
            <Path
              d="M0 106 C76 54 176 128 320 34"
              fill="none"
              stroke="#FFFFFF"
              strokeOpacity={0.34}
              strokeWidth="1.4"
            />
            {[20, 38, 56, 74, 92, 110, 128].map((y) => (
              <Line
                key={y}
                x1="0"
                y1={y}
                x2="320"
                y2={y - 16}
                stroke="#FFFFFF"
                strokeOpacity={0.045}
                strokeWidth="0.9"
              />
            ))}
            <Circle cx="268" cy="48" r="58" fill={`url(#${glowId})`} />
          </G>
        );

      case 'gold':
        // 24K Bullion Sunburst: radiant art-deco rays, golden double frame & bullion sheen
        return (
          <G>
            <Circle cx="268" cy="78" r="108" fill={`url(#${glowId})`} />
            {[-45, -30, -15, 0, 15, 30, 45, 60, 75].map((deg) => {
              const rad = (deg * Math.PI) / 180;
              const x2 = 278 - Math.cos(rad) * 210;
              const y2 = 82 - Math.sin(rad) * 210;
              return (
                <Line
                  key={deg}
                  x1="278"
                  y1="82"
                  x2={x2}
                  y2={y2}
                  stroke="#FDE68A"
                  strokeOpacity={0.11}
                  strokeWidth="1.1"
                />
              );
            })}
            <Circle
              cx="278"
              cy="82"
              r="44"
              fill="none"
              stroke="#F6D365"
              strokeOpacity={0.28}
              strokeWidth="1.2"
            />
            <Circle
              cx="278"
              cy="82"
              r="62"
              fill="none"
              stroke="#F6D365"
              strokeOpacity={0.16}
              strokeWidth="1"
              strokeDasharray="4 4"
            />
            <Rect
              x="8"
              y="8"
              width="304"
              height="140"
              rx="12"
              fill="none"
              stroke="#FDE68A"
              strokeOpacity={0.22}
              strokeWidth="0.9"
            />
          </G>
        );

      case 'platinum':
        // Royal Amethyst Platinum: liquid topographic contour waves + metallic diamond lattice
        return (
          <G>
            <Circle cx="256" cy="44" r="96" fill={`url(#${glowId})`} />
            <Path
              d="M-10 92 C68 42 152 132 238 66 C272 40 298 48 330 28"
              fill="none"
              stroke="#E9D5FF"
              strokeOpacity={0.34}
              strokeWidth="1.6"
            />
            <Path
              d="M-10 112 C74 62 156 146 244 84 C276 62 302 68 330 50"
              fill="none"
              stroke="#C084FC"
              strokeOpacity={0.28}
              strokeWidth="1.25"
            />
            <Path
              d="M-10 132 C80 86 164 162 252 104 C282 84 306 90 330 74"
              fill="none"
              stroke="#A855F7"
              strokeOpacity={0.22}
              strokeWidth="1"
            />
            <Polygon
              points="266,24 282,42 266,60 250,42"
              fill="none"
              stroke="#F3E8FF"
              strokeOpacity={0.38}
              strokeWidth="1.2"
            />
            <Polygon
              points="266,31 275,42 266,53 257,42"
              fill="#E9D5FF"
              opacity={0.16}
            />
          </G>
        );

      case 'diamond':
        // Black Diamond Centurion: faceted crystalline prisms, iridescent rays & diamond glints
        return (
          <G>
            <Circle cx="246" cy="52" r="110" fill={`url(#${glowId})`} />
            <Polygon points="196,0 264,0 232,78 164,52" fill={`url(#${prismId})`} opacity={0.42} />
            <Polygon points="264,0 320,0 320,66 232,78" fill="#E0F2FE" opacity={0.11} />
            <Polygon points="232,78 320,66 320,156 206,156" fill="#A855F7" opacity={0.14} />
            <Polygon points="164,52 232,78 206,156 122,156" fill="#38BDF8" opacity={0.09} />
            {/* Facet edges */}
            <Path
              d="M196 0 L164 52 L232 78 L264 0 M232 78 L320 66 M232 78 L206 156 M164 52 L122 156"
              fill="none"
              stroke="#E0F2FE"
              strokeOpacity={0.32}
              strokeWidth="1"
            />
            {/* Crisp 4-point diamond starlight sparkles */}
            <Path d="M232 69 L234 76 L241 78 L234 80 L232 87 L230 80 L223 78 L230 76 Z" fill="#FFFFFF" opacity={0.85} />
            <Path d="M278 28 L279.2 32.5 L283.5 34 L279.2 35.5 L278 40 L276.8 35.5 L272.5 34 L276.8 32.5 Z" fill="#BAE6FD" opacity={0.75} />
            <Path d="M164 46 L165 50.5 L169.5 52 L165 53.5 L164 58 L163 53.5 L158.5 52 L163 50.5 Z" fill="#E9D5FF" opacity={0.7} />
            <Rect
              x="7"
              y="7"
              width="306"
              height="142"
              rx="13"
              fill="none"
              stroke="#BAE6FD"
              strokeOpacity={0.28}
              strokeWidth="1"
            />
          </G>
        );

      case 'obsidian_apex':
        // Market Monopolist: cyan holographic market-pulse horizon & precision grid
        return (
          <G>
            <Circle cx="260" cy="46" r="95" fill={`url(#${glowId})`} />
            {[44, 78, 112].map((y) => (
              <Line
                key={y}
                x1="120"
                y1={y}
                x2="320"
                y2={y}
                stroke="#38BDF8"
                strokeOpacity={0.09}
                strokeWidth="0.8"
                strokeDasharray="3 5"
              />
            ))}
            <Path
              d="M92 126 L136 98 L168 110 L212 68 L244 82 L292 34 L320 44 L320 156 L92 156 Z"
              fill={`url(#${ribbonId})`}
              opacity={0.34}
            />
            <Path
              d="M92 126 L136 98 L168 110 L212 68 L244 82 L292 34 L320 44"
              fill="none"
              stroke="#7DD3FC"
              strokeOpacity={0.62}
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <Circle cx="212" cy="68" r="3" fill="#E0F2FE" />
            <Circle cx="292" cy="34" r="3.5" fill="#FFFFFF" />
          </G>
        );

      case 'gilded_gavel':
        // Auction Master: sculpted antique-gold cathedral gallery arches & crest medallion
        return (
          <G>
            <Circle cx="268" cy="78" r="98" fill={`url(#${glowId})`} />
            <Path
              d="M214 156 L214 78 A54 54 0 0 1 322 78 L322 156"
              fill="none"
              stroke="#FBBF24"
              strokeOpacity={0.28}
              strokeWidth="1.4"
            />
            <Path
              d="M230 156 L230 82 A38 38 0 0 1 306 82 L306 156"
              fill="none"
              stroke="#FDE68A"
              strokeOpacity={0.24}
              strokeWidth="1.1"
            />
            <Path
              d="M170 156 L170 96 A98 98 0 0 1 320 20"
              fill="none"
              stroke="#D97706"
              strokeOpacity={0.22}
              strokeWidth="1"
            />
            <Rect
              x="9"
              y="9"
              width="302"
              height="138"
              rx="11"
              fill="none"
              stroke="#FBBF24"
              strokeOpacity={0.26}
              strokeWidth="1"
            />
          </G>
        );

      case 'bullion_noir':
        // Vault Titan: embossed diagonal gold bullion bars & concentric vault-dial rings
        return (
          <G>
            <Circle cx="262" cy="76" r="92" fill={`url(#${glowId})`} />
            <Polygon points="212,0 242,0 166,156 136,156" fill={`url(#${ribbonId})`} opacity={0.28} />
            <Polygon points="256,0 280,0 204,156 180,156" fill={`url(#${ribbonId})`} opacity={0.22} />
            <Circle
              cx="266"
              cy="80"
              r="42"
              fill="none"
              stroke="#FDE047"
              strokeOpacity={0.34}
              strokeWidth="1.5"
            />
            <Circle
              cx="266"
              cy="80"
              r="30"
              fill="none"
              stroke="#EAB308"
              strokeOpacity={0.42}
              strokeWidth="1.2"
              strokeDasharray="6 4"
            />
            <Circle cx="266" cy="80" r="14" fill="none" stroke="#FEF08A" strokeOpacity={0.35} strokeWidth="1.2" />
          </G>
        );

      case 'crimson_executive':
        // Crisis Proof: sculptural ruby silk ribbons & razor rose-gold diagonal slash
        return (
          <G>
            <Circle cx="258" cy="54" r="98" fill={`url(#${glowId})`} />
            <Path
              d="M0 128 C82 70 164 142 252 56 C280 28 302 22 320 14 L320 74 C252 94 180 156 64 156 L0 156 Z"
              fill={`url(#${ribbonId})`}
              opacity={0.44}
            />
            <Path
              d="M0 128 C82 70 164 142 252 56 C280 28 302 22 320 14"
              fill="none"
              stroke="#FECDD3"
              strokeOpacity={0.5}
              strokeWidth="1.6"
            />
            <Line x1="184" y1="0" x2="320" y2="112" stroke="#FDA4AF" strokeOpacity={0.24} strokeWidth="1.1" />
          </G>
        );

      case 'royal_amethyst':
        // Holding Architect: interconnected imperial constellation nodes & golden orbital rings
        return (
          <G>
            <Circle cx="256" cy="70" r="98" fill={`url(#${glowId})`} />
            <Circle cx="258" cy="76" r="56" fill="none" stroke="#DDD6FE" strokeOpacity={0.22} strokeWidth="1.1" />
            <Circle cx="258" cy="76" r="34" fill="none" stroke="#FDE68A" strokeOpacity={0.32} strokeWidth="1.1" />
            <Path
              d="M196 108 L234 52 L286 44 L268 102 Z M234 52 L268 102"
              fill="none"
              stroke="#E9D5FF"
              strokeOpacity={0.34}
              strokeWidth="1.1"
            />
            <Circle cx="196" cy="108" r="3.2" fill="#FDE68A" opacity={0.85} />
            <Circle cx="234" cy="52" r="3.8" fill="#FFFFFF" opacity={0.9} />
            <Circle cx="286" cy="44" r="3.4" fill="#FDE68A" opacity={0.88} />
            <Circle cx="268" cy="102" r="3.2" fill="#E9D5FF" opacity={0.85} />
          </G>
        );

      case 'aurora_obsidian':
      default:
        // 7-Day Streak: luminous emerald-teal-violet aurora curtains & stardust
        return (
          <G>
            <Circle cx="242" cy="48" r="106" fill={`url(#${glowId})`} />
            <Path
              d="M0 98 C72 28 164 114 248 34 C280 6 302 18 320 6 L320 68 C246 112 152 64 44 134 L0 134 Z"
              fill={`url(#${prismId})`}
              opacity={0.48}
            />
            <Path
              d="M0 98 C72 28 164 114 248 34 C280 6 302 18 320 6"
              fill="none"
              stroke="#A7F3D0"
              strokeOpacity={0.55}
              strokeWidth="1.6"
            />
            <Circle cx="212" cy="44" r="2" fill="#ECFDF5" opacity={0.85} />
            <Circle cx="268" cy="30" r="2.4" fill="#A7F3D0" opacity={0.9} />
            <Circle cx="294" cy="64" r="1.8" fill="#DDD6FE" opacity={0.8} />
            <Circle cx="176" cy="68" r="1.5" fill="#6EE7B7" opacity={0.75} />
          </G>
        );
    }
  };

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width="100%" height="100%" viewBox="0 0 320 156" preserveAspectRatio="none">
        <Defs>
          {/* Specular diagonal luxury metallic sheen across top-left -> center */}
          <SvgGradient id={sheenId} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={card.sheenColor} stopOpacity="0.18" />
            <Stop offset="0.32" stopColor="#FFFFFF" stopOpacity="0.06" />
            <Stop offset="0.58" stopColor="#FFFFFF" stopOpacity="0" />
            <Stop offset="1" stopColor={card.sheenColor} stopOpacity="0.1" />
          </SvgGradient>
          <RadialGradient id={glowId} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={card.accentGlow} stopOpacity="0.34" />
            <Stop offset="0.55" stopColor={card.accentGlow} stopOpacity="0.1" />
            <Stop offset="1" stopColor={card.accentGlow} stopOpacity="0" />
          </RadialGradient>
          <SvgGradient id={ribbonId} x1="0" y1="0" x2="1" y2="0.6">
            <Stop offset="0" stopColor={card.labelColor} stopOpacity="0.16" />
            <Stop offset="0.5" stopColor={card.sheenColor} stopOpacity="0.46" />
            <Stop offset="1" stopColor={card.accentGlow} stopOpacity="0.14" />
          </SvgGradient>
          <SvgGradient id={prismId} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#6EE7B7" stopOpacity="0.52" />
            <Stop offset="0.5" stopColor="#38BDF8" stopOpacity="0.42" />
            <Stop offset="1" stopColor="#A855F7" stopOpacity="0.48" />
          </SvgGradient>
        </Defs>

        {renderTierComposition()}

        {/* Subtle metallic top specular glaze */}
        <Rect x="0" y="0" width="320" height="156" fill={`url(#${sheenId})`} />
      </Svg>
    </View>
  );
});

export const BankCardVisual = memo(function BankCardVisual({
  card,
  balance,
  variant = 'earnings',
}: {
  readonly card: BankCardSpec;
  readonly balance: MoneyString;
  readonly variant?: BankCardVariant;
}) {
  const { t, i18n } = useTranslation();
  const isEarnings = variant === 'earnings';
  const idPrefix = `${card.id}_${variant}`;

  return (
    <LinearGradient
      colors={[...card.gradient]}
      start={{ x: 0.04, y: 0 }}
      end={{ x: 0.96, y: 1 }}
      style={[
        styles.cardBase,
        isEarnings ? styles.cardEarnings : styles.cardShowcase,
        shadows.elevated,
        { borderColor: card.borderColor },
      ]}
    >
      <LuxuryCardArtwork card={card} idPrefix={idPrefix} />

      {/* Inner hairline specular rim */}
      <View
        pointerEvents="none"
        style={[styles.innerRim, { borderColor: `${card.sheenColor}22` }]}
      />

      {/* Top row: EMV Chip + NFC + Card Number | Expiry + Tier Name */}
      <View style={styles.topRow}>
        <View style={styles.topLeft}>
          <EmvChipSvg idPrefix={idPrefix} chipColors={card.chipColors} />
          <ContactlessSvg color={card.labelColor} />
          <Text style={[styles.cardMeta, { color: card.labelColor }]} numberOfLines={1}>
            {t('earnings.cardNumber')}
          </Text>
        </View>
        <View style={styles.topRight}>
          <Text style={[styles.cardMeta, { color: card.labelColor }]} numberOfLines={1}>
            {t('earnings.cardExpiry')}
          </Text>
        </View>
      </View>

      {/* Bottom block: Label + Tier pill on first line, 100%-width tabular Balance below */}
      <View style={styles.balanceCol}>
        <View style={styles.balanceLabelRow}>
          <Text style={[styles.balanceLabel, { color: card.labelColor }]}>
            {t('earnings.balanceLabel')}
          </Text>
          <View style={[styles.tierTag, { borderColor: `${card.labelColor}4A` }]}>
            <Text style={[styles.tierTagText, { color: card.labelColor }]} numberOfLines={1}>
              {t(card.nameKey)}
            </Text>
          </View>
        </View>
        <Text
          style={[
            isEarnings ? styles.balanceValueEarnings : styles.balanceValueShowcase,
            { color: card.accentText },
          ]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.58}
        >
          {formatMoney(balance, i18n.language, { compact: false })}
        </Text>
      </View>
    </LinearGradient>
  );
});

/**
 * Metallic brushed-wave teaser card used ONLY for the very next locked wealth tier
 * on MyCardsScreen so players get a tantalizing glimpse of the next luxury finish.
 */
export const BankCardTeaserVisual = memo(function BankCardTeaserVisual({
  card,
  requiredFortune,
}: {
  readonly card: BankCardSpec;
  readonly requiredFortune: MoneyString;
}) {
  const { t, i18n } = useTranslation();
  const waveGradId = `teaserWave_${card.id}`;
  const rimGradId = `teaserRim_${card.id}`;

  return (
    <View style={[styles.teaserCard, { borderColor: `${card.labelColor}40` }]}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Svg width="100%" height="100%" viewBox="0 0 320 156" preserveAspectRatio="none">
          <Defs>
            <SvgGradient id={waveGradId} x1="0" y1="0" x2="1" y2="0.45">
              <Stop offset="0" stopColor={card.gradient[0]} stopOpacity="0.98" />
              <Stop offset="0.38" stopColor={card.gradient[1]} stopOpacity="0.95" />
              <Stop offset="0.62" stopColor={card.sheenColor} stopOpacity="0.58" />
              <Stop offset="1" stopColor={card.gradient[2]} stopOpacity="0.96" />
            </SvgGradient>
            <SvgGradient id={rimGradId} x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor={card.labelColor} stopOpacity="0.1" />
              <Stop offset="0.5" stopColor={card.sheenColor} stopOpacity="0.72" />
              <Stop offset="1" stopColor={card.labelColor} stopOpacity="0.2" />
            </SvgGradient>
          </Defs>
          {/* Brushed metallic upper wave ribbon peeking into view */}
          <Path
            d="M0 0 L320 0 L320 72 C252 40 194 92 120 70 C70 55 36 22 0 12 Z"
            fill={`url(#${waveGradId})`}
          />
          {/* Fine brushed sheen streaks inside the wave */}
          <Line x1="48" y1="0" x2="124" y2="68" stroke="#FFFFFF" strokeOpacity={0.1} strokeWidth="1" />
          <Line x1="128" y1="0" x2="212" y2="62" stroke="#FFFFFF" strokeOpacity={0.14} strokeWidth="1.2" />
          <Line x1="214" y1="0" x2="288" y2="56" stroke="#FFFFFF" strokeOpacity={0.1} strokeWidth="1" />
          {/* Luminous metallic contour edge */}
          <Path
            d="M0 12 C36 22 70 55 120 70 C194 92 252 40 320 72"
            fill="none"
            stroke={`url(#${rimGradId})`}
            strokeWidth="1.8"
          />
          {/* Deep velvet shadow bottom wave */}
          <Path
            d="M0 132 C88 94 206 148 320 102 L320 156 L0 156 Z"
            fill="#000000"
            opacity={0.34}
          />
        </Svg>
      </View>

      <View style={styles.topRow}>
        <Text style={styles.teaserCardMeta}>{t('earnings.cardNumber')}</Text>
        <Text style={styles.teaserCardMeta}>{t('earnings.cardExpiry')}</Text>
      </View>

      <View style={styles.teaserBottom}>
        <Text style={styles.teaserReqLabel}>{t('cards.requiredFortune')}</Text>
        <Text
          style={styles.teaserReqValue}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.7}
        >
          {formatMoney(requiredFortune, i18n.language, { compact: false })}
        </Text>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  cardBase: {
    borderRadius: radii.xl,
    borderWidth: 1,
    overflow: 'hidden',
    justifyContent: 'space-between',
  },
  cardEarnings: {
    paddingHorizontal: spacing.xl,
    paddingVertical: 15,
    gap: 14,
  },
  cardShowcase: {
    minHeight: 158,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.lg,
    gap: spacing.lg,
  },
  innerRim: {
    ...StyleSheet.absoluteFill,
    margin: 2,
    borderRadius: radii.xl - 2,
    borderWidth: StyleSheet.hairlineWidth,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  topLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flexShrink: 1,
    minWidth: 0,
  },
  topRight: {
    flexShrink: 0,
  },
  cardMeta: {
    ...typography.caption,
    fontFamily: fontFamilies.semibold,
    letterSpacing: 1.15,
    ...financialStyles.tabularValue,
  },
  balanceCol: {
    gap: 3,
  },
  balanceLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  balanceLabel: {
    ...typography.micro,
    textTransform: 'uppercase',
    letterSpacing: 0.9,
    opacity: 0.9,
    flexShrink: 0,
  },
  balanceValueEarnings: {
    ...typography.display,
    fontSize: 32,
    lineHeight: 38,
    ...financialStyles.tabularValue,
  },
  balanceValueShowcase: {
    ...typography.display,
    fontSize: 28,
    lineHeight: 34,
    ...financialStyles.tabularValue,
  },
  tierTag: {
    backgroundColor: 'rgba(0, 0, 0, 0.30)',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radii.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
    maxWidth: '58%',
    flexShrink: 1,
  },
  tierTagText: {
    ...typography.micro,
    fontSize: 9.5,
    letterSpacing: 0.55,
    textTransform: 'uppercase',
    fontFamily: fontFamilies.bold,
  },
  teaserCard: {
    minHeight: 158,
    backgroundColor: '#13141A',
    borderRadius: radii.xl,
    borderWidth: 1,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.lg,
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  teaserCardMeta: {
    ...typography.caption,
    color: 'rgba(255, 255, 255, 0.55)',
    fontFamily: fontFamilies.semibold,
    letterSpacing: 1.15,
  },
  teaserBottom: {
    gap: 3,
  },
  teaserReqLabel: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  teaserReqValue: {
    ...typography.h1,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
    ...financialStyles.tabularValue,
  },
});
