import * as stylex from "@stylexjs/stylex";

export const colors = stylex.defineVars({
	canvas: "#f8f5ef",
	surface: "#fffdf9",
	surfaceMuted: "#f0ece4",
	ink: "#172321",
	inkMuted: "#5c6a66",
	line: "#d7dfda",
	teal: "#087f73",
	tealStrong: "#05645b",
	tealWash: "#dff2ed",
	danger: "#b42318",
	dangerWash: "#fbe9e7",
	white: "#ffffff",
});

export const spacing = {
	one: "4px",
	two: "8px",
	three: "12px",
	four: "16px",
	five: "20px",
	six: "24px",
	eight: "32px",
} as const;

export const styles = stylex.create({
	app: {
		backgroundColor: colors.canvas,
		color: colors.ink,
		fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
		minHeight: "100vh",
	},
	shell: {
		boxSizing: "border-box",
		marginInline: "auto",
		maxWidth: "680px",
		minHeight: "100vh",
		padding: spacing.six,
		width: "100%",
	},
	popup: {
		maxWidth: "320px",
		minHeight: "420px",
		padding: spacing.four,
	},
	header: {
		display: "grid",
		gap: spacing.two,
		marginBottom: spacing.six,
	},
	eyebrow: {
		color: colors.tealStrong,
		fontSize: "0.75rem",
		fontWeight: 700,
		letterSpacing: "0.08em",
		textTransform: "uppercase",
	},
	title: {
		fontSize: "clamp(1.75rem, 7vw, 2.5rem)",
		lineHeight: 1.1,
		margin: 0,
	},
	description: {
		color: colors.inkMuted,
		lineHeight: 1.5,
		margin: 0,
		maxWidth: "52ch",
	},
	content: {
		display: "grid",
		gap: spacing.four,
	},
	field: {
		display: "grid",
		gap: spacing.two,
	},
	label: {
		fontSize: "0.9375rem",
		fontWeight: 700,
	},
	input: {
		backgroundColor: colors.surface,
		borderColor: colors.line,
		borderRadius: spacing.one,
		borderStyle: "solid",
		borderWidth: "1px",
		boxSizing: "border-box",
		color: colors.ink,
		font: "inherit",
		minHeight: "44px",
		paddingInline: spacing.three,
		width: "100%",
		":focus-visible": {
			borderColor: colors.teal,
			outline: `3px solid ${colors.teal}`,
			outlineOffset: "2px",
		},
		":disabled": {
			cursor: "not-allowed",
			opacity: 0.65,
		},
	},
	inputInvalid: {
		borderColor: colors.danger,
	},
	hint: {
		color: colors.inkMuted,
		fontSize: "0.875rem",
		lineHeight: 1.4,
		margin: 0,
	},
	errorText: {
		color: colors.danger,
		fontSize: "0.875rem",
		lineHeight: 1.4,
		margin: 0,
	},
	button: {
		alignItems: "center",
		backgroundColor: colors.teal,
		borderColor: colors.teal,
		borderRadius: spacing.one,
		borderStyle: "solid",
		borderWidth: "1px",
		color: colors.white,
		cursor: "pointer",
		display: "inline-flex",
		font: "inherit",
		fontWeight: 700,
		justifyContent: "center",
		minHeight: "44px",
		paddingBlock: spacing.two,
		paddingInline: spacing.four,
		":focus-visible": {
			outline: `3px solid ${colors.tealStrong}`,
			outlineOffset: "2px",
		},
		":disabled": {
			cursor: "not-allowed",
			opacity: 0.65,
		},
	},
	buttonSecondary: {
		backgroundColor: colors.surface,
		borderColor: colors.line,
		color: colors.ink,
	},
	buttonDanger: {
		backgroundColor: colors.danger,
		borderColor: colors.danger,
	},
	notice: {
		borderRadius: spacing.one,
		borderStyle: "solid",
		borderWidth: "1px",
		padding: spacing.four,
	},
	noticeStatus: {
		backgroundColor: colors.tealWash,
		borderColor: colors.teal,
	},
	noticeError: {
		backgroundColor: colors.dangerWash,
		borderColor: colors.danger,
	},
	noticeTitle: {
		fontWeight: 700,
		margin: 0,
	},
	noticeBody: {
		marginBottom: 0,
		marginTop: spacing.two,
	},
	hostname: {
		alignItems: "center",
		backgroundColor: colors.surfaceMuted,
		borderRadius: spacing.one,
		display: "flex",
		gap: spacing.three,
		minHeight: "44px",
		padding: spacing.three,
	},
	hostnameLabel: {
		color: colors.inkMuted,
		fontSize: "0.8125rem",
	},
	hostnameValue: {
		fontWeight: 700,
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
	},
});
