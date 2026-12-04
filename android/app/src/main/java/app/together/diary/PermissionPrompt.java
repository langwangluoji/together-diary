package app.together.diary;

/** Shared by plugins that launch Android runtime permission dialogs. */
final class PermissionPrompt {
    static final PermissionPrompt shared = new PermissionPrompt();
    private Object owner;

    synchronized boolean begin(Object requester) {
        if (owner != null) return false;
        owner = requester;
        return true;
    }

    synchronized void finish(Object requester) {
        if (owner == requester) owner = null;
    }
}
