import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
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

function renderStockGraphic(id: string, fallbackColor: string, fallbackLabel: string): React.ReactElement {
  switch (id) {
    case 'renolt':
      return (
        <>
          <Defs>
            <SvgGradient id="renoltGrad" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor="#F1F5F9" />
              <Stop offset="0.5" stopColor="#94A3B8" />
              <Stop offset="1" stopColor="#334155" />
            </SvgGradient>
          </Defs>
          <Polygon
            points="32,7 54,19 48,47 32,57 16,47 10,19"
            fill="url(#renoltGrad)"
            stroke="#475569"
            strokeWidth="1.5"
          />
          <Polygon points="32,16 44,24 40,42 32,48 24,42 20,24" fill="#FFFFFF" />
          <Polygon points="32,22 39,28 36,38 32,42 28,38 25,28" fill="#1E293B" opacity={0.14} />
        </>
      );

    case 'hendaji':
      return (
        <>
          <Ellipse cx="32" cy="30" rx="25" ry="15" fill="#172554" stroke="#60A5FA" strokeWidth="3.5" />
          <Path
            d="M21 40 L26 20 M43 20 L38 40 M23 31 C29 29 35 31 41 29"
            stroke="#E0F2FE"
            strokeWidth="3.5"
            strokeLinecap="round"
            fill="none"
          />
          <SvgText
            x="32"
            y="55"
            textAnchor="middle"
            fill="#93C5FD"
            fontSize="8.5"
            fontWeight="800"
            letterSpacing="0.8"
          >
            HENDAJI
          </SvgText>
        </>
      );

    case 'toyoda':
      return (
        <>
          <Defs>
            <SvgGradient id="toyodaGrad" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#E2E8F0" />
              <Stop offset="0.55" stopColor="#64748B" />
              <Stop offset="1" stopColor="#CBD5E1" />
            </SvgGradient>
          </Defs>
          <Ellipse cx="32" cy="30" rx="26" ry="17" fill="url(#toyodaGrad)" />
          <Ellipse cx="32" cy="30" rx="21" ry="12.5" fill="#FFFFFF" />
          <Ellipse cx="32" cy="24" rx="16" ry="5" fill="none" stroke="#475569" strokeWidth="3.2" />
          <Ellipse cx="32" cy="30" rx="6.5" ry="12.5" fill="none" stroke="#475569" strokeWidth="3.2" />
        </>
      );

    case 'marcedes':
      return (
        <>
          <Defs>
            <SvgGradient id="marcGrad" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor="#E2E8F0" />
              <Stop offset="1" stopColor="#475569" />
            </SvgGradient>
          </Defs>
          <Circle cx="32" cy="32" r="24" fill="#FFFFFF" stroke="url(#marcGrad)" strokeWidth="4" />
          <Polygon points="32,10 35,31 32,34 29,31" fill="#475569" />
          <Polygon points="13,44 31,30 33,34 29,37" fill="#64748B" />
          <Polygon points="51,44 33,30 31,34 35,37" fill="#334155" />
        </>
      );

    case 'dmw':
      return (
        <>
          <Circle cx="32" cy="32" r="26" fill="#0F172A" />
          <Circle cx="32" cy="32" r="17" fill="#FFFFFF" />
          <Path d="M32 32 L32 15 A17 17 0 0 0 15 32 Z" fill="#FFFFFF" />
          <Path d="M32 32 L49 32 A17 17 0 0 0 32 15 Z" fill="#EF4444" />
          <Path d="M32 32 L15 32 A17 17 0 0 0 32 49 Z" fill="#EF4444" />
          <Path d="M32 32 L32 49 A17 17 0 0 0 49 32 Z" fill="#FFFFFF" />
          <Circle cx="32" cy="32" r="17" fill="none" stroke="#0F172A" strokeWidth="1.5" />
          <SvgText x="32" y="13" textAnchor="middle" fill="#FFFFFF" fontSize="6.8" fontWeight="800">
            D · M · W
          </SvgText>
        </>
      );

    case 'fort':
      return (
        <>
          <Ellipse cx="32" cy="32" rx="27" ry="15" fill="#1D4ED8" />
          <Ellipse cx="32" cy="32" rx="24" ry="12" fill="none" stroke="#FFFFFF" strokeWidth="1.6" />
          <SvgText
            x="32"
            y="36.5"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="13.5"
            fontStyle="italic"
            fontWeight="800"
          >
            Fort
          </SvgText>
        </>
      );

    case 'volgswagon':
      return (
        <>
          <Circle cx="32" cy="32" r="25" fill="#FFFFFF" stroke="#1E40AF" strokeWidth="4" />
          <Path
            d="M21 15 L32 33 L43 15"
            fill="none"
            stroke="#1E40AF"
            strokeWidth="4.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Path
            d="M17 24 L26 48 L32 36 L38 48 L47 24"
            fill="none"
            stroke="#1E40AF"
            strokeWidth="4.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      );

    case 'add':
      return (
        <>
          <Circle cx="32" cy="32" r="26" fill="#29ABE2" />
          <Circle cx="32" cy="30" r="13" fill="#93C5FD" opacity={0.45} stroke="#FFFFFF" strokeWidth="1.3" />
          <Ellipse cx="32" cy="30" rx="6.5" ry="13" fill="none" stroke="#FFFFFF" strokeWidth="1.2" />
          <Path d="M19 30 H45 M21 24 H43 M21 36 H43" stroke="#FFFFFF" strokeWidth="1.1" />
          <Rect x="13" y="42" width="38" height="10" rx="4" fill="#0369A1" opacity={0.85} />
          <SvgText x="32" y="49.5" textAnchor="middle" fill="#FFFFFF" fontSize="8" fontWeight="800">
            AD&amp;D
          </SvgText>
        </>
      );

    case 'naek':
      return (
        <>
          <Circle cx="32" cy="32" r="26" fill="#0F172A" />
          <SvgText
            x="32"
            y="28"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="10"
            fontWeight="900"
            letterSpacing="0.8"
          >
            NAEK
          </SvgText>
          <Path
            d="M16 38 C22 46 31 44 49 32 C35 38 25 40 20 35 Z"
            fill="#FFFFFF"
          />
        </>
      );

    case 'xoml':
      return (
        <>
          <Circle cx="32" cy="32" r="26" fill="#EF4444" />
          <Path d="M22 21 L42 43 M42 21 L22 43" stroke="#FFFFFF" strokeWidth="5.5" strokeLinecap="round" />
        </>
      );

    case 'vznx':
      return (
        <>
          <Circle cx="32" cy="32" r="26" fill="#0F172A" />
          <Path
            d="M19 29 L29 44 L45 19"
            fill="none"
            stroke="#EF4444"
            strokeWidth="6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      );

    case 'koko':
      return (
        <>
          <Circle cx="32" cy="32" r="26" fill="#E11D48" />
          <Path
            d="M14 35 C22 24 42 40 50 28"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="4.5"
            strokeLinecap="round"
          />
          <SvgText x="32" y="26" textAnchor="middle" fill="#FFFFFF" fontSize="9.5" fontWeight="800">
            KOKO
          </SvgText>
        </>
      );

    case 'jjph':
      return (
        <>
          <Circle cx="32" cy="32" r="26" fill="#0EA5E9" />
          <Rect x="27" y="16" width="10" height="32" rx="3" fill="#FFFFFF" />
          <Rect x="16" y="27" width="32" height="10" rx="3" fill="#FFFFFF" />
        </>
      );

    case 'bnva':
      return (
        <>
          <Circle cx="32" cy="32" r="26" fill="#1E40AF" />
          <Polygon points="32,14 48,24 16,24" fill="#FFFFFF" />
          <Rect x="19" y="27" width="5" height="16" rx="1" fill="#FFFFFF" />
          <Rect x="29.5" y="27" width="5" height="16" rx="1" fill="#FFFFFF" />
          <Rect x="40" y="27" width="5" height="16" rx="1" fill="#FFFFFF" />
          <Rect x="16" y="45" width="32" height="4" rx="1" fill="#93C5FD" />
        </>
      );

    case 'aple':
      return (
        <>
          <Circle cx="32" cy="32" r="26" fill="#1E293B" />
          <Circle cx="32" cy="36" r="12" fill="#FFFFFF" />
          <Path d="M32 23 C33 17 38 14 41 15 C40 19 36 23 32 23 Z" fill="#FFFFFF" />
          <Circle cx="41" cy="33" r="4.5" fill="#1E293B" />
        </>
      );

    case 'nvdax':
      return (
        <>
          <Circle cx="32" cy="32" r="26" fill="#10B981" />
          <Path
            d="M15 32 C22 20 42 20 49 32 C42 44 22 44 15 32 Z"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="3.5"
          />
          <Circle cx="32" cy="32" r="6" fill="#FFFFFF" />
        </>
      );

    case 'tslo':
      return (
        <>
          <Circle cx="32" cy="32" r="26" fill="#EA580C" />
          <Path d="M18 22 C27 18 37 18 46 22" fill="none" stroke="#FFFFFF" strokeWidth="4.5" strokeLinecap="round" />
          <Path d="M32 21 V48" stroke="#FFFFFF" strokeWidth="5" strokeLinecap="round" />
        </>
      );

    case 'amznx':
      return (
        <>
          <Circle cx="32" cy="32" r="26" fill="#1E293B" />
          <SvgText x="32" y="34" textAnchor="middle" fill="#FFFFFF" fontSize="14" fontWeight="900">
            a
          </SvgText>
          <Path
            d="M19 39 C26 46 39 46 46 39"
            fill="none"
            stroke="#F59E0B"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
          <Polygon points="44,36 49,39 45,44" fill="#F59E0B" />
        </>
      );

    default:
      return (
        <>
          <Circle cx="32" cy="32" r="26" fill={fallbackColor} />
          <SvgText x="32" y="37" textAnchor="middle" fill="#FFFFFF" fontSize="14" fontWeight="800">
            {fallbackLabel.slice(0, 3).toUpperCase()}
          </SvgText>
        </>
      );
  }
}

function renderCryptoGraphic(id: string, fallbackColor: string, fallbackLabel: string): React.ReactElement {
  switch (id) {
    case 'btcx':
      return (
        <>
          <Circle cx="32" cy="32" r="26" fill="#F59E0B" />
          <SvgText x="32" y="42" textAnchor="middle" fill="#FFFFFF" fontSize="29" fontWeight="900">
            ₿
          </SvgText>
        </>
      );

    case 'ethx':
      return (
        <>
          <Circle cx="32" cy="32" r="26" fill="#6374F1" />
          <Polygon points="32,12 20,33 32,40" fill="#FFFFFF" />
          <Polygon points="32,12 44,33 32,40" fill="#E0E7FF" />
          <Polygon points="32,43 20,36 32,52" fill="#FFFFFF" />
          <Polygon points="32,43 44,36 32,52" fill="#C7D2FE" />
        </>
      );

    case 'solx':
      return (
        <>
          <Circle cx="32" cy="32" r="26" fill="#0F172A" />
          <Polygon points="20,20 46,20 42,25 16,25" fill="#2DD4BF" />
          <Polygon points="16,30 42,30 46,35 20,35" fill="#60A5FA" />
          <Polygon points="20,40 46,40 42,45 16,45" fill="#A855F7" />
        </>
      );

    case 'adax':
      return (
        <>
          <Circle cx="32" cy="32" r="26" fill="#2563EB" />
          <G fill="#FFFFFF">
            <Circle cx="32" cy="32" r="4" />
            <Circle cx="32" cy="20" r="2.6" />
            <Circle cx="32" cy="44" r="2.6" />
            <Circle cx="21" cy="26" r="2.6" />
            <Circle cx="43" cy="26" r="2.6" />
            <Circle cx="21" cy="38" r="2.6" />
            <Circle cx="43" cy="38" r="2.6" />
          </G>
        </>
      );

    case 'dotx':
      return (
        <>
          <Circle cx="32" cy="32" r="26" fill="#EC4899" />
          <G fill="#FFFFFF">
            <Circle cx="32" cy="18" r="3.6" />
            <Circle cx="32" cy="46" r="3.6" />
            <Circle cx="20" cy="25" r="3.6" />
            <Circle cx="44" cy="25" r="3.6" />
            <Circle cx="20" cy="39" r="3.6" />
            <Circle cx="44" cy="39" r="3.6" />
          </G>
        </>
      );

    case 'dogx':
      return (
        <>
          <Circle cx="32" cy="32" r="26" fill="#D97706" />
          <SvgText x="33" y="42" textAnchor="middle" fill="#FFFFFF" fontSize="27" fontWeight="900">
            Ð
          </SvgText>
        </>
      );

    case 'avax':
      return (
        <>
          <Circle cx="32" cy="32" r="26" fill="#EF4444" />
          <Polygon points="32,16 47,44 37,44 32,33 27,44 17,44" fill="#FFFFFF" />
        </>
      );

    case 'ltcx':
      return (
        <>
          <Circle cx="32" cy="32" r="26" fill="#64748B" />
          <SvgText x="32" y="42" textAnchor="middle" fill="#FFFFFF" fontSize="28" fontWeight="900">
            Ł
          </SvgText>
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
