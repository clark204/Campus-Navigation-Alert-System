// The CNAS-web colors (resources/css/app.css, Tailwind @theme) and the ones of the approved app design
// (docs/superpowers/designs/mobile-app). Light mode only for now.
export const colors = {
  primary: '#581825',
  primaryHover: '#3D0F18',
  secondary: '#C59B27',
  /** The gold of buttons, the open tab and "now". Text on it is `onAmber`, never maroon. */
  amber: '#F0B429',
  amberPressed: '#DFA31C',
  onAmber: '#2B0A11',
  /** A soft gold: the chosen row, a tip. */
  lit: '#F9E6B8',
  /** A soft maroon: behind icons, a pressed row. */
  tint: '#F5ECEA',
  /** The empty part of a road, a plain tag, a grey block. */
  road: '#EEE8E1',
  /** The dotted walkway between steps and tabs. */
  dots: '#CDB98A',
  text: '#212529',
  muted: '#565D64',
  /** Small marks that are not text: chevrons, a switch that is off. */
  faint: '#8B8680',
  placeholder: '#6D6660',
  white: '#FFFFFF',
  bg: '#FAF8F5',
  surface: '#FFFFFF',
  border: '#E5E0DB',
  inputBorder: '#CFC7BF',
  alarm: '#B3121B',
  alarmDeep: '#7A0A10',
  alarmTint: '#F7DFE1',
  safe: '#0F6B3A',
  safeTint: '#E3F1E6',
  onSafeTint: '#2F5A41',
  hazard: '#F2B705',
  drill: '#24201B',
  warning: '#C2410C',
  warningTint: '#FCE5D8',
  advisory: '#FDE047',
  advisoryTint: '#FBF1C4',
  advisoryText: '#1C1917',
  onAdvisoryTint: '#6B5200',
  error: '#B3121B',
  errorTint: '#FBEDEE',
  /** Around the campus on every map. */
  field: '#D4E8C4',
  /** Where you are, and the 360° photo lines. */
  blue: '#1A73E8',
};

export const fonts = {
  regular: 'InstrumentSans_400Regular',
  medium: 'InstrumentSans_500Medium',
  semibold: 'InstrumentSans_600SemiBold',
  bold: 'InstrumentSans_700Bold',
};

// Large on purpose: the app is read outdoors, often in a hurry.
export const type = {
  title: { fontFamily: fonts.semibold, fontSize: 28, lineHeight: 34, letterSpacing: -0.5, color: colors.primary },
  heading: { fontFamily: fonts.semibold, fontSize: 20, lineHeight: 26, letterSpacing: -0.2, color: colors.text },
  row: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 23, color: colors.text },
  body: { fontFamily: fonts.regular, fontSize: 17, lineHeight: 25, color: colors.text },
  small: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21, color: colors.muted },
  label: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, color: colors.text },
} as const;

export const space = { xs: 4, sm: 8, md: 16, lg: 20, xl: 28 };
export const radius = { sm: 12, md: 14, lg: 20, sheet: 24 };

/** The shadow of things that float over a map. */
export const floating = {
  shadowColor: colors.primaryHover,
  shadowOpacity: 0.24,
  shadowRadius: 8,
  shadowOffset: { width: 0, height: 2 },
  elevation: 5,
} as const;
