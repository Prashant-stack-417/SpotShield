import React from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
  type ViewStyle,
} from 'react-native';
import {colors, radius, touchTarget} from '../theme';

export function Card({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: ViewStyle;
}) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function SectionTitle({title, subtitle}: {title: string; subtitle?: string}) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {subtitle ? <Text style={styles.sectionSub}>{subtitle}</Text> : null}
    </View>
  );
}

export function ToggleRow({
  label,
  hint,
  value,
  onChange,
  disabled,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <TouchableOpacity
      activeOpacity={0.75}
      disabled={disabled}
      onPress={() => onChange(!value)}
      style={[styles.toggleRow, disabled && styles.disabled]}>
      <View style={styles.toggleMeta}>
        <Text style={styles.rowLabel}>{label}</Text>
        {hint ? <Text style={styles.rowHint}>{hint}</Text> : null}
      </View>
      <Switch
        value={value}
        disabled={disabled}
        onValueChange={onChange}
        trackColor={{false: '#2f3d34', true: colors.accent}}
        thumbColor={value ? '#ffffff' : '#c7d1ca'}
      />
    </TouchableOpacity>
  );
}

export function ActionButton({
  label,
  onPress,
  variant = 'secondary',
  busy,
  disabled,
  compact,
  style,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  busy?: boolean;
  disabled?: boolean;
  compact?: boolean;
  style?: ViewStyle;
}) {
  const isDisabled = Boolean(disabled || busy);
  return (
    <TouchableOpacity
      activeOpacity={0.78}
      disabled={isDisabled}
      onPress={onPress}
      accessibilityRole="button"
      style={[
        styles.btn,
        compact && styles.btnCompact,
        variant === 'primary' && styles.btnPrimary,
        variant === 'danger' && styles.btnDanger,
        variant === 'ghost' && styles.btnGhost,
        isDisabled && styles.disabled,
        style,
      ]}>
      {busy ? (
        <ActivityIndicator
          size="small"
          color={variant === 'primary' ? colors.accentText : colors.text}
        />
      ) : (
        <Text
          numberOfLines={1}
          style={[
            styles.btnText,
            variant === 'primary' && styles.btnTextPrimary,
            variant === 'danger' && styles.btnTextDanger,
          ]}>
          {label}
        </Text>
      )}
    </TouchableOpacity>
  );
}

export function ChipButton({
  style,
  label,
  active,
  onPress,
}: {
  label: string;
  active?: boolean;
  style?: ViewStyle;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{selected: !!active}}
      style={[styles.chip, style, active && styles.chipActive]}>
      <Text style={[styles.chipText, active && styles.chipTextActive]}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

export function Badge({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: 'neutral' | 'ok' | 'warn' | 'danger' | 'info';
}) {
  return (
    <View
      style={[
        styles.badge,
        tone === 'ok' && {backgroundColor: colors.accentDim, borderColor: colors.accentBorder},
        tone === 'warn' && {backgroundColor: colors.warnBg, borderColor: colors.warn},
        tone === 'danger' && {backgroundColor: colors.dangerBg, borderColor: colors.danger},
        tone === 'info' && {backgroundColor: colors.infoBg, borderColor: colors.info},
      ]}>
      <Text
        style={[
          styles.badgeText,
          tone === 'ok' && {color: colors.accent},
          tone === 'warn' && {color: colors.warn},
          tone === 'danger' && {color: colors.danger},
          tone === 'info' && {color: colors.info},
        ]}>
        {label}
      </Text>
    </View>
  );
}

export function ToastBanner({
  toast,
}: {
  toast: {msg: string; isError?: boolean} | null;
}) {
  if (!toast) return null;
  return (
    <View
      pointerEvents="none"
      style={[styles.toastWrap, toast.isError && styles.toastError]}>
      <Text style={styles.toastText}>{toast.msg}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 10,
  },
  sectionHeader: {
    gap: 2,
    marginTop: 6,
    marginBottom: 4,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '700',
  },
  sectionSub: {
    color: colors.subtext,
    fontSize: 12.5,
    lineHeight: 17,
  },
  toggleRow: {
    minHeight: touchTarget.min,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 6,
  },
  toggleMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  rowLabel: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '600',
  },
  rowHint: {
    color: colors.subtext,
    fontSize: 12,
    lineHeight: 16,
  },
  btn: {
    minHeight: touchTarget.min,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
  },
  btnCompact: {
    minHeight: 44,
    paddingHorizontal: 12,
  },
  btnPrimary: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  btnDanger: {
    backgroundColor: colors.dangerBg,
    borderColor: 'rgba(239,68,68,0.45)',
  },
  btnGhost: {
    backgroundColor: 'transparent',
    borderColor: 'transparent',
  },
  btnText: {
    color: colors.text,
    fontSize: 13.5,
    fontWeight: '700',
  },
  btnTextPrimary: {
    color: colors.accentText,
  },
  btnTextDanger: {
    color: '#fca5a5',
  },
  chip: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipActive: {
    backgroundColor: colors.accentDim,
    borderColor: colors.accentBorder,
  },
  chipText: {
    textAlign: 'center',
    flexShrink: 1,
    color: colors.subtext,
    fontSize: 13,
    fontWeight: '600',
  },
  chipTextActive: {
    color: colors.accent,
  },
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
  },
  badgeText: {
    color: colors.subtext,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  disabled: {
    opacity: 0.45,
  },
  toastWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 84,
    backgroundColor: '#13261a',
    borderColor: colors.accentBorder,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 11,
    zIndex: 99,
  },
  toastError: {
    backgroundColor: '#351515',
    borderColor: 'rgba(239,68,68,0.65)',
  },
  toastText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
});
