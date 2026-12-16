from temporalio import activity


@activity.defn
async def deposit(account: str, amount: int) -> None:
    # A real application would call a bank here, passing an idempotency key
    # so that retrying this Activity cannot pay the employee twice. This
    # example just logs the deposit so you can watch it in the Worker's output.
    info = activity.info()
    key = f"{info.workflow_run_id}-{info.activity_id}"
    activity.logger.info(f"Depositing ${amount} into account {account} (key {key})")
