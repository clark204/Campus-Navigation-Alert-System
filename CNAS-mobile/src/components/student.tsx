import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'react-native-reanimated';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';

// The website's walking student (CNAS-web partials/walking-student.blade.php, js/campus-walk/student.js). The steps
// follow the distance walked, so the feet don't slide; `pace` (0 standing to 1 walking) blends into standing and looking
// at the phone.

type Props = {
  height: number;
  /** Full steps (left and right) taken so far. */
  strides?: number;
  pace?: number;
  /** 1 to the right, -1 to the left. */
  facing?: 1 | -1;
};

export function Student({ height, strides = 0, pace = 0, facing = 1 }: Props) {
  const step = strides * Math.PI * 2;
  const turn = (degrees: number, x: number, y: number) => `rotate(${(-degrees).toFixed(1)} ${x} ${y})`;
  const leg = (at: number) => ({ thigh: turn(pace * (25 * Math.sin(at) + 3), 0, -46), shin: turn(-pace * (8 + 46 * Math.max(0, Math.cos(at))), 0, -24) });
  const front = leg(step);
  const back = leg(step + Math.PI);
  return (
    <Svg width={(height * 64) / 106} height={height} viewBox="-32 -104 64 106" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <Ellipse cx={0} cy={0} rx={17} ry={5} fill="#2A0810" opacity={0.35} />
      <G transform={`scale(${facing} 1)`}>
        <G transform={turn(pace * 24 * Math.sin(step) - 4, 0, -76)}>
          <Path d="M0-76V-61" stroke="#D9D3CE" strokeWidth={8} />
          <G transform={turn(8 + pace * 14, 0, -61)}>
            <Path d="M0-61V-48" stroke="#C98F69" strokeWidth={6} />
          </G>
        </G>
        <G transform={back.thigh}>
          <Path d="M0-46V-24" stroke="#1B2036" strokeWidth={10} />
          <G transform={back.shin}>
            <Path d="M0-24V-6" stroke="#1B2036" strokeWidth={8.5} />
            <Path d="M-1-3H7" stroke="#0E0E12" strokeWidth={6} />
          </G>
        </G>
        <Rect x={-18} y={-79} width={13} height={27} rx={5} fill="#F0B429" />
        <Path d="M-14-66H-9" stroke="#A6801C" strokeWidth={2} />
        <G transform={front.thigh}>
          <Path d="M0-46V-24" stroke="#262C48" strokeWidth={10.5} />
          <G transform={front.shin}>
            <Path d="M0-24V-6" stroke="#262C48" strokeWidth={9} />
            <Path d="M-1-3H8" stroke="#17171D" strokeWidth={6} />
          </G>
        </G>
        <Path d="M-7-80H5Q9-80 9-75L8-45H-8L-9-75Q-9-80-7-80Z" fill="#FFFDF8" />
        <Path d="M-5-80Q-9-66-5-54" stroke="#C59B27" strokeWidth={3} />
        <G transform={turn((1 - pace) * -10, 1, -84)}>
          <Path d="M1-86V-80" stroke="#C98F69" strokeWidth={7} />
          <Circle cx={1.5} cy={-92} r={9.5} fill="#DDA57F" />
          <Path d="M11-92Q11-104 0-104Q-11-103-10-91Q-9-85-5-85Q-5-92 0-95Q7-94 11-97Z" fill="#1A1214" />
          <Circle cx={7.5} cy={-91} r={1.2} fill="#1A1214" />
        </G>
        <G transform={turn(pace * -18 * Math.sin(step) + (1 - pace) * 14, 0, -76)}>
          <G transform={turn(24 + (1 - pace) * 72, 0, -61)}>
            <Path d="M0-61V-48" stroke="#DDA57F" strokeWidth={6} />
            <Rect x={-3} y={-50} width={10} height={5} rx={1.5} fill="#14141A" />
          </G>
          <Path d="M0-76V-62" stroke="#EFEAE4" strokeWidth={8.5} />
        </G>
      </G>
    </Svg>
  );
}

const FRAME_MS = 32;

/**
 * One walk from 0 to 1 each time `key` changes (and `play` is on): how far along the student is, and their pace. At once
 * there with reduce motion. About 30 pictures a second: enough for a small figure, and easy on the phone.
 */
export function useWalk(key: string | number, seconds: number, play = true): { share: number; pace: number } {
  const reduced = useReducedMotion();
  const [walk, setWalk] = useState({ key, share: 0, pace: 0 });
  const frame = useRef<ReturnType<typeof requestAnimationFrame> | null>(null);
  useEffect(() => {
    if (!play || reduced) return;
    const began = Date.now();
    let last = 0;
    const step = () => {
      const now = Date.now() - began;
      const share = Math.min(1, now / (seconds * 1000));
      if (now - last >= FRAME_MS || share === 1) {
        last = now;
        setWalk({ key, share, pace: share === 1 ? 0 : Math.min(1, (1 - share) * 12, share * 20 + 0.2) });
      }
      if (share < 1) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
    return () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    };
  }, [key, seconds, play, reduced]);
  if (reduced) return { share: 1, pace: 0 };
  return walk.key === key ? walk : { share: 0, pace: 0 };
}
