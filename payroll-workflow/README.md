# Payroll Example

This is an example Temporal application that runs payroll for an employee.
When an employee is hired, the workflow deposits their pay every 14 days
for as long as they remain employed. The instructions below begin by
shortening the pay period to 14 seconds, so that you can watch several
pay periods go by.

It demonstrates two ways to interact with a running workflow:

* A **signal** changes the state of the workflow. This example has one signal
  to change the employee's pay rate (`set_pay_rate`) and another to end their
  employment (`end_employment`).
* A **query** reads a value from the workflow without changing it. This
  example has one query that returns the current pay rate (`get_pay_rate`)
  and another that returns the total amount paid so far (`get_cumulative_amount`).

## Project files

| File | Purpose |
| --- | --- |
| `workflow.py` | The `PayrollWorkflow` definition, including its signals and queries. |
| `activities.py` | The `deposit` activity, which records a single payment. |
| `worker.py` | Runs the worker that executes the workflow and activities. |
| `start_payroll.py` | Starts payroll for a new employee. |
| `set_pay_rate.py` | Sends a signal to change the pay rate. |
| `query_pay_rate.py` | Queries the current pay rate. |
| `query_cumulative_amount.py` | Queries the total amount paid so far. |
| `end_employment.py` | Sends a signal to end employment and stop payroll. |
| `shared.py` | Settings shared across the scripts, such as the task queue name and workflow ID. |

## Prerequisites

* The [`uv`](https://docs.astral.sh/uv/getting-started/installation/) package
  manager, with the `uv` command in your executable path.
* [Python 3.10](https://www.python.org/downloads/) or higher.
* The [Temporal CLI](https://docs.temporal.io/cli#install), with the
  `temporal` command in your executable path.

## Running the example

Unless stated otherwise, run each command from the directory containing
this `README.md`.

### Shorten the pay period

Edit `workflow.py` and change `days=14` to `seconds=14` in this line:

```python
            await workflow.sleep(timedelta(days=14))
```

This makes each pay period last 14 seconds instead of 14 days. Without this
change, you would have to wait two weeks between deposits, and the
**End employment** step would take up to two weeks to complete.

### Start the Temporal development server

Open a terminal and start a local Temporal Service if it is not already
running:

```command
temporal server start-dev
```

Leave this running. You can follow the payroll workflow's progress in the
Web UI at <http://localhost:8233/> as you complete the steps that follow.

### Set up project dependencies

In a second terminal, run the following command to install the project
dependencies:

```command
uv sync
```

### Start the worker

In that same terminal, start the worker:

```command
uv run python worker.py
```

The worker processes the workflow and activities. Log messages from each
deposit will appear in the worker's terminal window.

### Hire the employee

In a third terminal, run the following command to start payroll for a new
employee:

```command
uv run python start_payroll.py
```

Since this is a long-running workflow, the command is designed to submit
the request and then exit. If you open the Temporal Web UI in your browser
(<http://localhost:8233/>), you should see a new payroll workflow listed
there. Click it to view the details.

The workflow deposits the first payment right away, so you will see a deposit
in the worker's terminal output immediately. It then waits until the next
pay period before making another deposit. The starting pay rate is $2000
per period, set in `start_payroll.py`.

The workflow spends almost all of its time waiting. That wait is done with
a durable timer, so the workflow consumes no resources between deposits
and would resume on schedule even if every worker is restarted in the
meantime. Run the commands that follow in the third terminal. They let you
interact with the workflow while it runs.

### Query the current pay rate

Run the following to ask the workflow what the employee is currently paid
per pay period:

```command
uv run python query_pay_rate.py
```

This issues a query to the workflow, retrieving the current value of the
variable that holds the pay rate.

### Change the pay rate

Run the following to give the employee a raise:

```command
uv run python set_pay_rate.py
```

This sends a signal that sets the pay rate to $2750 (you can change this
by modifying the `new_pay_rate` variable in that file). You can confirm the
change by running `query_pay_rate.py` again. The new amount applies to all
future deposits.

### Query the total amount paid

Run the following to ask the workflow how much it has paid the employee so
far, across all pay periods:

```command
uv run python query_cumulative_amount.py
```

This issues a query to the workflow, retrieving the running total that the
workflow updates after each deposit. 

If you'd like to see Durable Execution in action, press Ctrl+C in the
worker's terminal to kill it (Python prints a `KeyboardInterrupt` traceback
when you do this; that is expected), then run the command from the **Start the
worker** section to start a new worker. Afterwards, run the previous
command to retrieve the total amount paid to the employee. You should find
that, while the value may now be higher if one or more pay periods have
since elapsed, the previous amount paid remains accounted for. No data
was lost and no extra payments were made. This is the power of Durable
Execution.


### End employment

Run the following to end the employment:

```command
uv run python end_employment.py
```

This sends a signal that stops the payroll. The workflow finishes the next
time it wakes at the start of the next pay period, at which point it sees that
employment has ended and completes instead of making another deposit. With
the 14-second pay period, this happens within 14 seconds. You can
watch its status change to Completed in the Web UI. Because each payment is
made at the start of a pay period, the final payment covers the period in which
employment ended.

## Running perpetually: Continue-As-New

Temporal records each deposit and each timer in the workflow's event history,
so the history grows a little with each pay period. Temporal limits how large
a history may grow, and this workflow could run for decades before reaching that
limit, but a small change would allow it to run perpetually without ever reaching
the limit. This is done by using a Temporal feature known as Continue-As-New, 
which completes the current run and immediately starts a new one, with the
same workflow ID and an empty history, passing along whatever state is needed
in the new run. This must be performed prior to reaching the history size limit,
but Temporal can recommend when it is time to do this, so the end of each loop
iteration in `run` could include these two lines:

```python
if workflow.info().is_continue_as_new_suggested():
    workflow.continue_as_new(args=[account, self.pay_rate])
```

To ensure the cumulative amount query will return the employee's total pay
across all runs, not just the current one, the workflow would need to pass the
current value for cumulative pay to the new run, for example as a third argument
to `run`.
