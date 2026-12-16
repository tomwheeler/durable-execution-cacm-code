# e-Book Order Example

This project is a Temporal application that processes orders for
electronic books. After charging the customer, it sends them an email
containing the link they use to access the e-book they purchased.

## Prerequisites

* The [`uv`](https://docs.astral.sh/uv/getting-started/installation/) package
  manager, with the `uv` command in your executable path.
* [Python 3.10](https://www.python.org/downloads/) or higher.
* The [Temporal CLI](https://docs.temporal.io/cli#install), with the
  `temporal` command in your executable path.

This code has been tested on macOS (Tahoe on an Apple Silicon M2),
Linux (Debian 13.4 on x86\_64), and Windows 11 (x86\_64). It is
expected to work on any system with a similar configuration, as
well as slight variations of it (for example, macOS Sonoma, Windows
10, or Fedora Linux).

## Running the example

This example uses three terminal windows (or tabs): one for the Temporal
service, one for the worker, and one for submitting orders. Unless stated
otherwise, run each command from the directory containing this `README.md`.

### Start the Temporal service
If the Temporal service is not already running locally, open the first
terminal and start it now:

```command
temporal server start-dev
```

Leave this running.

### Set up project dependencies
Open the second terminal and run the following command to set up the
project dependencies, which include the Temporal Python SDK:

```command
uv sync
```

### Start the worker
In that same terminal, start the worker:

```command
uv run python worker.py
```

Leave this running as well. The log messages that are written as the
workflow and activities run are displayed in this terminal.

### Submit an order

#### Happy path
You will now place an order. The code that creates the required
input data and submits the workflow execution request to the Temporal
Service, which results in the worker processing the order, is in the
`submit_order.py` file.

Review the code if you like. Afterward, open the third terminal and
run the following command to submit the order:

```command
uv run python submit_order.py
```

The command waits for the order to finish and then prints the receipt.
Most of the time, the order completes successfully and the receipt
shows the full amount charged. However, the `send_email` activity is
written to fail occasionally, so about one in five orders will instead
be refunded and report an amount charged of zero. The "Email failure
and compensation" section below explains why.

#### Payment failure
The `charge_customer` activity is written to make it easy to induce
a failure on demand. Do this by creating an empty file named `charge.fail`
in your home directory. On macOS or Linux, run this command:

```command
touch ~/charge.fail
```

On Windows, run this command in PowerShell:

```command
New-Item -ItemType File "$HOME\charge.fail"
```

After you have created that file, run the following in the third
terminal to submit a new order:

```command
uv run python submit_order.py
```

This time, the command does not return right away. It waits for the
order to finish, which cannot happen until the charge succeeds, so leave
it running.

If you open your browser to <http://localhost:8233/>, you should see
that this execution is still running. If you click it in the table, 
the Temporal Web UI will display its detail page. This shows that the
activity has failed and is being retried. Temporal waits one second
before the first retry and doubles the wait after each failed attempt,
up to a maximum of 100 seconds between attempts. The worker's terminal
shows a warning with a traceback for each failed attempt; this is
expected, since the failure is intentional.

If you want to see how the application is able to survive a crash,
press Ctrl+C in the second terminal, where the worker is running. (Python
prints a `KeyboardInterrupt` traceback when you do this; that is expected.)
Then run `uv run python worker.py` in that terminal again to start a new
worker. You should observe in the Web UI that the `validate_coupon`
activity was not duplicated upon restart and that the retry attempts for
the `charge_customer` activity have resumed.

If you want to see an automatic recovery instead, start a second
worker in another terminal just before you kill the first one. The
remaining worker takes over the next time Temporal retries the charge,
which, depending on how many attempts have already failed, may take up
to 100 seconds. In a production system, it is typical to run dozens or
hundreds of workers across multiple machines, which improves both
application availability and throughput.

Finally, remove the `charge.fail` file (`rm ~/charge.fail` on macOS or
Linux, or `Remove-Item "$HOME\charge.fail"` in PowerShell). The next
retry attempt will succeed, which may take up to 100 seconds, and the
execution will proceed with the `send_email` activity. The
`submit_order.py` command in the third terminal then prints the receipt.

#### Email failure and compensation
The `send_email` activity is coded to randomly fail in roughly one out of 
five attempts. Unlike the `charge_customer` failure above, this one is
non-retryable, so the failure propagates back to the workflow instead
of being retried as it otherwise would. Since that email contains the
link to the e-book, a customer who does not receive it has not received
what they paid for, so the workflow responds by running the
`refund_customer` activity. This is an example of a compensating
action that undoes an earlier step when a later one fails. When this
happens, the order confirmation reports an amount charged of zero, and
the Web UI will show `refund_customer` in the timeline and event
history. The worker's terminal also shows a warning with a traceback for
the failed `send_email` activity; this is expected, since the failure is
simulated. Because the failure is random, a handful of orders may all
succeed. If you submit about ten orders, you will probably see both
outcomes.

A real application would probably retry a failed email a few times,
by setting a `retry_policy` with `maximum_attempts` on this activity
call, before giving up and issuing a refund. This example makes the
failure non-retryable so that you can see the refund without waiting
through several failed attempts.
