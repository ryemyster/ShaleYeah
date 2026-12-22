# Try a model service

Use this to find out whether a model service, gateway or local server gives answers that Geowiz
accepts, and how hard it is to set up. It needs Python, the `openai` package and the service's own
instructions. It does not need the rest of ShaleYeah.

**Start with Gemini or Claude directly** if you work alone and have a key for one of them. The
[model guide](../model-providers.md#where-to-start) explains when a gateway is worth it.

## Run it

1. Read only the instructions of the service that you are trying. Write down its address, model
   name and key as you would for any other program.
2. Put the key alone in a file, and make it private with `chmod 600`.
3. Run:

   ```bash
   pip install openai
   python try_it.py --base-url https://your-service.example/v1 --model MODEL --key-file KEY
   ```

`PASS` means that Geowiz would accept the answer. `FAIL` names what was wrong, for example a
missing field, or another model answering than the one you asked for.

The data is made up. Everything you send goes through the service, and whoever runs a gateway can
read it, so do not put real logs in a trial.

## Record what happened

We want to know what a first-time operator can do alone, so ask a person who has not used this
project. Copy this into an issue, without any key:

| Question | Answer |
| --- | --- |
| Service and version, date | |
| Model asked for, and model that answered | |
| Time from opening the instructions to the first result | |
| Result (`PASS`, or the `FAIL` lines) | |
| Each place where help was needed, and what helped | |
| Would you be comfortable running this for a month? Why? | |

A `PASS` shows that the service can produce the right shape. It does not qualify the model: the
Geologist still needs [its own checks](../model-providers.md#prove-the-model-before-you-use-it).
