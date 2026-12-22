"""Errors shared by the Google Calendar and Slack connections."""


class IntegrationError(RuntimeError):
    """The other service failed. The message is safe to show to the user."""


class ReconnectNeeded(IntegrationError):
    """Access was revoked or expired; only the user can fix it by connecting again."""
