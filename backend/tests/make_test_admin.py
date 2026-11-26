# Creates a TEST_ master admin (testing only, removed at end of run). Usage: python make_test_admin.py create|delete
import asyncio
import sys
sys.path.insert(0, "/app/backend")
from core import db  # noqa: E402
from seed import user_doc  # noqa: E402

EMAIL = "test_master_admin@example.com"
PW = "TestAdmin2026x"


async def main(action):
    if action == "create":
        if not await db.users.find_one({"email": EMAIL}):
            await db.users.insert_one(user_doc("TEST_Master", "Admin", EMAIL, "ADMIN", PW, admin_level="MASTER", admin_function="TEST"))
        print("created")
    else:
        r = await db.users.delete_one({"email": EMAIL})
        print("deleted", r.deleted_count)


asyncio.run(main(sys.argv[1]))
