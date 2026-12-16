import asyncio

from shared import TASK_QUEUE_NAME, WORKFLOW_ID
from temporalio.client import Client
from temporalio.exceptions import WorkflowAlreadyStartedError
from workflow import PayrollWorkflow


async def main():
    client = await Client.connect("localhost:7233", namespace="default")

    # The employee's bank account number and their pay (in dollars) for
    # each pay period.
    account = "123456789"
    pay = 2000

    try:
        handle = await client.start_workflow(
            PayrollWorkflow.run,
            args=[account, pay],
            id=WORKFLOW_ID,
            task_queue=TASK_QUEUE_NAME,
        )
    except WorkflowAlreadyStartedError:
        print(f"Payroll is already running (Workflow ID: {WORKFLOW_ID}). "
              "Run end_employment.py, then wait for the current run to "
              "complete at the start of the next pay period before starting "
              "payroll again.")
        return
    print(f"Started payroll. Workflow ID: {handle.id}")


if __name__ == "__main__":
    asyncio.run(main())
