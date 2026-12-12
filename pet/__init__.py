"""PET — the Personal Terminal system.

A system of its own, based on Apex: its own bridge process, its own
config root, an account model born multi-account, phones first.
Built per the design of record (goals/navi-apex/files/
pet-system-design.md). One shared tree with the seat Apex; this
package is the PET flavor's whole server side — a package of
modules, one per concern, never one giant file.
"""

VERSION = "1.0"
SYSTEM = "PET"
BRIDGE_NAME = "navi-pet-bridge"
