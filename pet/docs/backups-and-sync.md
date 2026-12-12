# Backups and sync

Your instance-space is yours to carry. Two roads, your choice,
under Accounts & Backup:

- **GitHub** — connect once with a device code; PET keeps a
  private `navi-backup` repository in your account.
- **GitLab** — connect with a backup grant on the house GitLab;
  the grant's tokens live only in your instance-space, mode 0600,
  and the repository is checked to belong to you before a byte
  moves.

A backup carries your Soul, Memory, operator memory, persona
shards, settings, voice choice, chats, Vault, and RAG packs — the
manifest is hashed file by file, and a restore refuses a tampered
manifest by name before touching anything.

**Sync** is the same machinery on the account level: pull the
newest copy, merge (chats converge newest-wins per chat), push.
Push-on-write keeps every signed-in surface within seconds of the
last write. Writes made offline queue in the outbox and land once,
in order, with receipts.
