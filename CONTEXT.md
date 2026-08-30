# Bloktica

Bloktica protects access to one configured website with a local PIN. It is a deliberate-friction tool, not an operating-system security boundary.

## Language

**Protected website**:
The exact hostname whose HTTP and HTTPS pages Bloktica redirects to its lock screen.
_Avoid_: Blocked site, blacklist

**Lock screen**:
The extension-owned page that replaces a navigation to the protected website until the user enters the correct PIN.
_Avoid_: Block page, overlay

**Tab unlock**:
Permission for one browser tab to access the protected website until that tab closes or the user locks all tabs.
_Avoid_: Session, login

**PIN credential**:
The versioned salt, PBKDF2 parameters, and derived verifier stored by Bloktica. It never contains the PIN itself.
_Avoid_: Password, PIN hash

**Cooldown**:
The persisted delay after repeated incorrect PIN attempts.
_Avoid_: Ban, lockout
