from datetime import timedelta
from temporalio import workflow

# Pass this import through the sandbox without reloading the module
with workflow.unsafe.imports_passed_through():
    from activities import deposit


@workflow.defn
class PayrollWorkflow:
    def __init__(self):
        self.is_employed = True
        self.pay_rate = 0
        self.cumulative_pay = 0

    @workflow.run
    async def run(self, account: str, pay_rate: int) -> None:
        self.pay_rate = pay_rate
        while self.is_employed:
            amount = self.pay_rate  # deposit and total agree if rate changes
            await workflow.execute_activity(deposit, args=[account, amount],
                start_to_close_timeout=timedelta(seconds=30))
            self.cumulative_pay += amount
            await workflow.sleep(timedelta(days=14))

    @workflow.signal
    def end_employment(self): self.is_employed = False
    @workflow.signal
    def set_pay_rate(self, pay_rate: int): self.pay_rate = pay_rate
    @workflow.query
    def get_pay_rate(self) -> int: return self.pay_rate
    @workflow.query
    def get_cumulative_amount(self) -> int: return self.cumulative_pay
