import * as stylex from "@stylexjs/stylex";
import type {
	ButtonHTMLAttributes,
	InputHTMLAttributes,
	ReactNode,
} from "react";
import { useEffect, useRef } from "react";

import { styles } from "./tokens.stylex";

export type PageShellProps = {
	eyebrow?: string;
	title: string;
	description?: string;
	children: ReactNode;
	popup?: boolean;
};

export function PageShell({
	eyebrow,
	title,
	description,
	children,
	popup = false,
}: PageShellProps) {
	const titleRef = useRef<HTMLHeadingElement>(null);
	// The heading title is the screen-transition signal; focus it after each change.
	// biome-ignore lint/correctness/useExhaustiveDependencies: title changes represent screen transitions
	useEffect(() => {
		titleRef.current?.focus();
	}, [title]);
	return (
		<div {...stylex.props(styles.app)}>
			<main
				aria-label={title}
				{...stylex.props(styles.shell, popup && styles.popup)}
			>
				<header {...stylex.props(styles.header)}>
					{eyebrow ? (
						<div {...stylex.props(styles.eyebrow)}>{eyebrow}</div>
					) : null}
					<h1 ref={titleRef} tabIndex={-1} {...stylex.props(styles.title)}>
						{title}
					</h1>
					{description ? (
						<p {...stylex.props(styles.description)}>{description}</p>
					) : null}
				</header>
				<div {...stylex.props(styles.content)}>{children}</div>
			</main>
		</div>
	);
}

export type FieldProps = Omit<
	InputHTMLAttributes<HTMLInputElement>,
	"id" | "name"
> & {
	id: string;
	label: string;
	description?: string;
	error?: string | undefined;
};

function Field({ id, label, description, error, ...inputProps }: FieldProps) {
	const descriptionId = description ? `${id}-description` : undefined;
	const errorId = error ? `${id}-error` : undefined;
	const describedBy =
		[descriptionId, errorId].filter(Boolean).join(" ") || undefined;

	return (
		<div {...stylex.props(styles.field)}>
			<label htmlFor={id} {...stylex.props(styles.label)}>
				{label}
			</label>
			<input
				{...inputProps}
				id={id}
				aria-describedby={describedBy}
				aria-errormessage={errorId}
				aria-invalid={error ? true : undefined}
				{...stylex.props(styles.input, Boolean(error) && styles.inputInvalid)}
			/>
			{description ? (
				<p id={descriptionId} {...stylex.props(styles.hint)}>
					{description}
				</p>
			) : null}
			{error ? (
				<p id={errorId} role="alert" {...stylex.props(styles.errorText)}>
					{error}
				</p>
			) : null}
		</div>
	);
}

export type TextFieldProps = FieldProps;

export function TextField(props: TextFieldProps) {
	return <Field type="text" {...props} />;
}

export type PinFieldProps = FieldProps;

export function PinField(props: PinFieldProps) {
	return (
		<Field
			autoComplete="new-password"
			inputMode="numeric"
			pattern="[0-9]{6,12}"
			minLength={6}
			maxLength={12}
			type="password"
			{...props}
		/>
	);
}

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
	variant?: "primary" | "secondary" | "danger";
};

export function Button({
	variant = "primary",
	type = "button",
	...props
}: ButtonProps) {
	return (
		<button
			{...props}
			type={type}
			{...stylex.props(
				styles.button,
				variant === "secondary" && styles.buttonSecondary,
				variant === "danger" && styles.buttonDanger,
			)}
		/>
	);
}

export type NoticeProps = {
	tone: "status" | "error";
	title: string;
	children?: ReactNode;
};

export function Notice({ tone, title, children }: NoticeProps) {
	return (
		<div
			role={tone === "error" ? "alert" : "status"}
			{...stylex.props(
				styles.notice,
				tone === "error" ? styles.noticeError : styles.noticeStatus,
			)}
		>
			<p {...stylex.props(styles.noticeTitle)}>{title}</p>
			{children ? <p {...stylex.props(styles.noticeBody)}>{children}</p> : null}
		</div>
	);
}

export type HostnameSummaryProps = { hostname: string };

export function HostnameSummary({ hostname }: HostnameSummaryProps) {
	return (
		<div {...stylex.props(styles.hostname)}>
			<span {...stylex.props(styles.hostnameLabel)}>Protected website</span>
			<span title={hostname} {...stylex.props(styles.hostnameValue)}>
				{hostname}
			</span>
		</div>
	);
}

export { colors, spacing, styles } from "./tokens.stylex";
