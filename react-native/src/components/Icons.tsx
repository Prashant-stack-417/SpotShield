import React from 'react';
import {StyleSheet, View} from 'react-native';

interface IconProps {
  color?: string;
  size?: number;
  active?: boolean;
}

/** Pure geometric View icons matching Spotify Android styling without native SVG deps. */
export function HomeIcon({color = '#ffffff', size = 22, active = false}: IconProps) {
  const stroke = active ? 0 : 2;
  const roof = Math.round(size * 0.44);
  const bodyW = Math.round(size * 0.68);
  const bodyH = Math.round(size * 0.46);
  const doorW = Math.round(size * 0.22);
  const doorH = Math.round(size * 0.24);
  return (
    <View style={[styles.box, {width: size, height: size}]}>
      <View
        style={{
          width: 0,
          height: 0,
          borderLeftWidth: roof,
          borderRightWidth: roof,
          borderBottomWidth: Math.round(size * 0.36),
          borderLeftColor: 'transparent',
          borderRightColor: 'transparent',
          borderBottomColor: color,
          marginBottom: -2,
        }}
      />
      <View
        style={{
          width: bodyW,
          height: bodyH,
          borderBottomLeftRadius: 2,
          borderBottomRightRadius: 2,
          backgroundColor: active ? color : 'transparent',
          borderLeftWidth: stroke,
          borderRightWidth: stroke,
          borderBottomWidth: stroke,
          borderColor: color,
          alignItems: 'center',
          justifyContent: 'flex-end',
        }}>
        <View
          style={{
            width: doorW,
            height: doorH,
            borderTopLeftRadius: 2,
            borderTopRightRadius: 2,
            backgroundColor: active ? '#000000' : 'transparent',
            borderTopWidth: active ? 0 : 2,
            borderLeftWidth: active ? 0 : 2,
            borderRightWidth: active ? 0 : 2,
            borderColor: color,
          }}
        />
      </View>
    </View>
  );
}

export function SearchIcon({color = '#ffffff', size = 22, active = false}: IconProps) {
  const ring = Math.round(size * 0.66);
  const borderW = active ? 3 : 2;
  return (
    <View style={[styles.box, {width: size, height: size}]}>
      <View
        style={{
          width: ring,
          height: ring,
          borderRadius: ring / 2,
          borderWidth: borderW,
          borderColor: color,
          transform: [{translateX: -2}, {translateY: -2}],
        }}
      />
      <View
        style={{
          position: 'absolute',
          width: Math.round(size * 0.34),
          height: borderW,
          borderRadius: 2,
          backgroundColor: color,
          right: 1,
          bottom: 3,
          transform: [{rotate: '45deg'}],
        }}
      />
    </View>
  );
}

export function LibraryIcon({color = '#ffffff', size = 22, active = false}: IconProps) {
  const barW = active ? 3 : 2;
  const h = Math.round(size * 0.78);
  return (
    <View
      style={[
        styles.box,
        {width: size, height: size, flexDirection: 'row', alignItems: 'flex-end', gap: 3},
      ]}>
      <View style={{width: barW, height: h, borderRadius: 1, backgroundColor: color}} />
      <View style={{width: barW, height: h, borderRadius: 1, backgroundColor: color}} />
      <View
        style={{
          width: barW,
          height: h,
          borderRadius: 1,
          backgroundColor: color,
          marginLeft: 2,
          transform: [{rotate: '-20deg'}, {translateY: -1}],
        }}
      />
    </View>
  );
}

export function SpotShieldIcon({color = '#ffffff', size = 22, active = false}: IconProps) {
  const barW = Math.round(size * 0.8);
  const h = active ? 2.5 : 2;
  return (
    <View style={[styles.box, {width: size, height: size, gap: 4}]}>
      <View style={{width: barW, height: h, backgroundColor: color, borderRadius: 2}}>
        <View
          style={{
            position: 'absolute',
            left: '20%',
            top: -3,
            width: 7,
            height: 7,
            borderRadius: 4,
            backgroundColor: active ? '#1ed760' : color,
          }}
        />
      </View>
      <View style={{width: barW, height: h, backgroundColor: color, borderRadius: 2}}>
        <View
          style={{
            position: 'absolute',
            right: '18%',
            top: -3,
            width: 7,
            height: 7,
            borderRadius: 4,
            backgroundColor: active ? '#1ed760' : color,
          }}
        />
      </View>
      <View style={{width: barW, height: h, backgroundColor: color, borderRadius: 2}}>
        <View
          style={{
            position: 'absolute',
            left: '40%',
            top: -3,
            width: 7,
            height: 7,
            borderRadius: 4,
            backgroundColor: active ? '#1ed760' : color,
          }}
        />
      </View>
    </View>
  );
}

export function PlayIcon({color = '#ffffff', size = 18}: IconProps) {
  const h = Math.round(size * 0.5);
  return (
    <View style={[styles.box, {width: size, height: size}]}>
      <View
        style={{
          width: 0,
          height: 0,
          borderTopWidth: h,
          borderBottomWidth: h,
          borderLeftWidth: Math.round(size * 0.82),
          borderTopColor: 'transparent',
          borderBottomColor: 'transparent',
          borderLeftColor: color,
          marginLeft: Math.round(size * 0.14),
        }}
      />
    </View>
  );
}

export function PauseIcon({color = '#ffffff', size = 18}: IconProps) {
  const barW = Math.max(3, Math.round(size * 0.28));
  const barH = Math.round(size * 0.86);
  return (
    <View
      style={[
        styles.box,
        {width: size, height: size, flexDirection: 'row', gap: Math.max(3, Math.round(size * 0.22))},
      ]}>
      <View style={{width: barW, height: barH, borderRadius: 1.5, backgroundColor: color}} />
      <View style={{width: barW, height: barH, borderRadius: 1.5, backgroundColor: color}} />
    </View>
  );
}

export function SkipNextIcon({color = '#ffffff', size = 18}: IconProps) {
  const h = Math.round(size * 0.4);
  return (
    <View style={[styles.box, {width: size, height: size, flexDirection: 'row'}]}>
      <View
        style={{
          width: 0,
          height: 0,
          borderTopWidth: h,
          borderBottomWidth: h,
          borderLeftWidth: Math.round(size * 0.56),
          borderTopColor: 'transparent',
          borderBottomColor: 'transparent',
          borderLeftColor: color,
        }}
      />
      <View
        style={{
          width: 2.5,
          height: h * 2,
          borderRadius: 1,
          backgroundColor: color,
        }}
      />
    </View>
  );
}

export function BackIcon({color = '#ffffff', size = 22}: IconProps) {
  const arm = Math.round(size * 0.42);
  return (
    <View style={[styles.box, {width: size, height: size}]}>
      <View
        style={{
          position: 'absolute',
          width: Math.round(size * 0.72),
          height: 2.2,
          borderRadius: 1.5,
          backgroundColor: color,
        }}
      />
      <View
        style={{
          position: 'absolute',
          left: Math.round(size * 0.14),
          width: arm,
          height: arm,
          borderLeftWidth: 2.2,
          borderBottomWidth: 2.2,
          borderColor: color,
          transform: [{rotate: '45deg'}],
        }}
      />
    </View>
  );
}

export function ReloadIcon({color = '#ffffff', size = 18}: IconProps) {
  return (
    <View style={[styles.box, {width: size, height: size}]}>
      <View
        style={{
          width: size - 3,
          height: size - 3,
          borderRadius: size,
          borderWidth: 2,
          borderColor: color,
          borderRightColor: 'transparent',
          transform: [{rotate: '-30deg'}],
        }}
      />
      <View
        style={{
          position: 'absolute',
          right: 1,
          top: 3,
          width: 0,
          height: 0,
          borderTopWidth: 4,
          borderBottomWidth: 4,
          borderLeftWidth: 5,
          borderTopColor: 'transparent',
          borderBottomColor: 'transparent',
          borderLeftColor: color,
          transform: [{rotate: '35deg'}],
        }}
      />
    </View>
  );
}

export function GlobeIcon({color = '#ffffff', size = 18}: IconProps) {
  const d = size - 2;
  return (
    <View
      style={[
        styles.box,
        {
          width: d,
          height: d,
          borderRadius: d / 2,
          borderWidth: 1.8,
          borderColor: color,
          overflow: 'hidden',
        },
      ]}>
      <View style={{position: 'absolute', width: d, height: 1.5, backgroundColor: color}} />
      <View
        style={{
          position: 'absolute',
          width: Math.round(d * 0.48),
          height: d,
          borderRadius: d / 2,
          borderWidth: 1.5,
          borderColor: color,
        }}
      />
    </View>
  );
}

export function HeartIcon({color = '#ffffff', size = 20}: IconProps) {
  const lobe = Math.round(size * 0.56);
  return (
    <View style={[styles.box, {width: size, height: size}]}>
      <View
        style={{
          width: lobe,
          height: lobe,
          backgroundColor: color,
          transform: [{rotate: '45deg'}, {translateY: 2}],
          borderRadius: 2,
        }}>
        <View
          style={{
            position: 'absolute',
            top: -lobe / 2,
            left: 0,
            width: lobe,
            height: lobe,
            borderRadius: lobe / 2,
            backgroundColor: color,
          }}
        />
        <View
          style={{
            position: 'absolute',
            top: 0,
            left: -lobe / 2,
            width: lobe,
            height: lobe,
            borderRadius: lobe / 2,
            backgroundColor: color,
          }}
        />
      </View>
    </View>
  );
}

export function MusicNoteIcon({color = '#b3b3b3', size = 22}: IconProps) {
  const head = Math.round(size * 0.34);
  return (
    <View style={[styles.box, {width: size, height: size}]}>
      <View
        style={{
          position: 'absolute',
          right: Math.round(size * 0.28),
          top: Math.round(size * 0.14),
          width: 2.5,
          height: Math.round(size * 0.62),
          backgroundColor: color,
        }}
      />
      <View
        style={{
          position: 'absolute',
          right: Math.round(size * 0.16),
          top: Math.round(size * 0.14),
          width: Math.round(size * 0.32),
          height: 3.5,
          borderRadius: 1,
          backgroundColor: color,
          transform: [{rotate: '20deg'}],
        }}
      />
      <View
        style={{
          position: 'absolute',
          right: Math.round(size * 0.26),
          bottom: Math.round(size * 0.16),
          width: head + 2,
          height: head,
          borderRadius: head,
          backgroundColor: color,
          transform: [{rotate: '-18deg'}],
        }}
      />
    </View>
  );
}

export function ChevronDownIcon({color = '#ffffff', size = 22}: IconProps) {
  const arm = Math.round(size * 0.48);
  return (
    <View style={[styles.box, {width: size, height: size}]}>
      <View
        style={{
          width: arm,
          height: arm,
          borderRightWidth: 2.2,
          borderBottomWidth: 2.2,
          borderColor: color,
          transform: [{rotate: '45deg'}, {translateY: -3}],
        }}
      />
    </View>
  );
}

export function SkipPrevIcon({color = '#ffffff', size = 20}: IconProps) {
  const h = Math.round(size * 0.4);
  return (
    <View style={[styles.box, {width: size, height: size, flexDirection: 'row'}]}>
      <View
        style={{
          width: 2.6,
          height: h * 2,
          borderRadius: 1,
          backgroundColor: color,
        }}
      />
      <View
        style={{
          width: 0,
          height: 0,
          borderTopWidth: h,
          borderBottomWidth: h,
          borderRightWidth: Math.round(size * 0.56),
          borderTopColor: 'transparent',
          borderBottomColor: 'transparent',
          borderRightColor: color,
        }}
      />
    </View>
  );
}

export function ShuffleIcon({color = '#ffffff', size = 20}: IconProps) {
  const w = Math.round(size * 0.85);
  return (
    <View style={[styles.box, {width: size, height: size}]}>
      <View
        style={{
          position: 'absolute',
          width: w,
          height: 2,
          borderRadius: 1,
          backgroundColor: color,
          transform: [{rotate: '28deg'}],
        }}
      />
      <View
        style={{
          position: 'absolute',
          width: w,
          height: 2,
          borderRadius: 1,
          backgroundColor: color,
          transform: [{rotate: '-28deg'}],
        }}
      />
      <View
        style={{
          position: 'absolute',
          right: 1,
          top: 3,
          width: 0,
          height: 0,
          borderTopWidth: 3.5,
          borderBottomWidth: 3.5,
          borderLeftWidth: 4.5,
          borderTopColor: 'transparent',
          borderBottomColor: 'transparent',
          borderLeftColor: color,
        }}
      />
      <View
        style={{
          position: 'absolute',
          right: 1,
          bottom: 3,
          width: 0,
          height: 0,
          borderTopWidth: 3.5,
          borderBottomWidth: 3.5,
          borderLeftWidth: 4.5,
          borderTopColor: 'transparent',
          borderBottomColor: 'transparent',
          borderLeftColor: color,
        }}
      />
    </View>
  );
}

export function RepeatIcon({color = '#ffffff', size = 20}: IconProps) {
  return (
    <View style={[styles.box, {width: size, height: size}]}>
      <View
        style={{
          width: Math.round(size * 0.82),
          height: Math.round(size * 0.6),
          borderRadius: 4,
          borderWidth: 2,
          borderColor: color,
        }}
      />
      <View
        style={{
          position: 'absolute',
          right: 1,
          top: Math.round(size * 0.14),
          width: 0,
          height: 0,
          borderTopWidth: 3.5,
          borderBottomWidth: 3.5,
          borderLeftWidth: 5,
          borderTopColor: 'transparent',
          borderBottomColor: 'transparent',
          borderLeftColor: color,
        }}
      />
      <View
        style={{
          position: 'absolute',
          left: 1,
          bottom: Math.round(size * 0.14),
          width: 0,
          height: 0,
          borderTopWidth: 3.5,
          borderBottomWidth: 3.5,
          borderRightWidth: 5,
          borderTopColor: 'transparent',
          borderBottomColor: 'transparent',
          borderRightColor: color,
        }}
      />
    </View>
  );
}

export function QueueIcon({color = '#ffffff', size = 20}: IconProps) {
  const w = Math.round(size * 0.82);
  return (
    <View style={[styles.box, {width: size, height: size, gap: 4}]}>
      <View style={{width: w, height: 2, borderRadius: 1, backgroundColor: color}} />
      <View style={{width: w, height: 2, borderRadius: 1, backgroundColor: color}} />
      <View style={{width: Math.round(w * 0.65), height: 2, borderRadius: 1, backgroundColor: color, alignSelf: 'flex-start', marginLeft: Math.round((size - w) / 2)}} />
    </View>
  );
}

export function ClockIcon({color = '#ffffff', size = 20}: IconProps) {
  const d = size - 2;
  return (
    <View style={[styles.box, {width: d, height: d, borderRadius: d / 2, borderWidth: 1.8, borderColor: color}]}>
      <View style={{position: 'absolute', width: 1.8, height: d * 0.28, backgroundColor: color, top: d * 0.2}} />
      <View style={{position: 'absolute', width: d * 0.24, height: 1.8, backgroundColor: color, right: d * 0.22}} />
    </View>
  );
}

export function LikedCover({
  size = 56,
  borderRadius = 6,
  heartSize,
}: {
  size?: number;
  borderRadius?: number;
  heartSize?: number;
}) {
  const h = heartSize ?? Math.max(16, Math.round(size * 0.36));
  return (
    <View
      style={[
        styles.box,
        {
          width: size,
          height: size,
          borderRadius,
          backgroundColor: '#3f15d6',
          overflow: 'hidden',
        },
      ]}>
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: -size * 0.3,
          left: -size * 0.2,
          width: size * 1.1,
          height: size * 1.1,
          backgroundColor: '#220b9c',
          transform: [{rotate: '-35deg'}],
          opacity: 0.72,
        }}
      />
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          bottom: -size * 0.38,
          right: -size * 0.22,
          width: size * 1.2,
          height: size * 0.9,
          backgroundColor: '#6d62e8',
          transform: [{rotate: '-35deg'}],
          opacity: 0.55,
        }}
      />
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          bottom: -size * 0.45,
          right: -size * 0.12,
          width: size * 0.95,
          height: size * 0.55,
          backgroundColor: '#9fd0e5',
          transform: [{rotate: '-35deg'}],
          opacity: 0.52,
        }}
      />
      <HeartIcon color="#ffffff" size={h} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
