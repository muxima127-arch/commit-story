/** A commit as read from `git log`, before any interpretation. */
export interface RawCommit {
  /** Full 40 (or 64) character object id. */
  hash: string;
  /** Parent object ids. More than one parent means a merge commit. */
  parents: string[];
  subject: string;
  body: string;
}

/** A commit after Conventional Commits parsing. */
export interface ParsedCommit extends RawCommit {
  /** Lowercased type (`feat`, `fix`, ...) or null when the subject is not a valid, known type. */
  type: string | null;
  scope: string | null;
  /** The text after `type(scope): `, or the whole subject when `type` is null. */
  description: string;
  /** True for `type!:` subjects and `BREAKING CHANGE:` footers. */
  breaking: boolean;
  /** Text of the `BREAKING CHANGE:` footer, when present. */
  breakingNote: string | null;
  isMerge: boolean;
}

export interface Section {
  id: string;
  title: string;
  commits: ParsedCommit[];
}
