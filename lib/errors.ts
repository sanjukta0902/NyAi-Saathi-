export class UserFacingError extends Error {
  /**
   * @param message English message (logs, admins).
   * @param status HTTP status.
   * @param code Screen-text key (lib/i18n/en.json) so the page can show the message in the user's language.
   */
  constructor(
    message: string,
    public status = 400,
    public code?: string,
  ) {
    super(message);
  }
}
