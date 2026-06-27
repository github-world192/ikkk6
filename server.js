require('dotenv').config();
const express = require('express');
const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(express.json());

// Create a customer
app.post('/api/customers', async (req, res) => {
  try {
    const { email, name } = req.body;
    const customer = await stripe.customers.create({ email, name });
    res.json(customer);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Create a subscription checkout session
app.post('/api/create-checkout-session', async (req, res) => {
  try {
    const { customerId, priceId } = req.body;
    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      payment_method_types: ['card'],
      line_items: [{ price: priceId, quantity: 1 }],
      mode: 'subscription',
      success_url: `${req.headers.origin || 'http://localhost:3000'}/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${req.headers.origin || 'http://localhost:3000'}/cancel`,
    });
    res.json({ sessionId: session.id, url: session.url });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get customer subscriptions
app.get('/api/customers/:customerId/subscriptions', async (req, res) => {
  try {
    const subscriptions = await stripe.subscriptions.list({
      customer: req.params.customerId,
      status: 'all',
    });
    res.json(subscriptions.data);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Cancel a subscription
app.post('/api/subscriptions/:subscriptionId/cancel', async (req, res) => {
  try {
    const subscription = await stripe.subscriptions.cancel(req.params.subscriptionId);
    res.json(subscription);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Stripe webhook
app.post('/webhook', express.raw({ type: 'application/json' }), (req, res) => {
  const sig = req.headers['stripe-signature'];
  let event;

  try {
    event = stripe.webhooks.constructEvent(req.body, sig, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    console.log(`Webhook signature verification failed.`);
    return res.sendStatus(400);
  }

  switch (event.type) {
    case 'checkout.session.completed':
      console.log('Payment succeeded!');
      break;
    case 'invoice.payment_succeeded':
      console.log('Invoice paid!');
      break;
    case 'customer.subscription.deleted':
      console.log('Subscription canceled!');
      break;
    default:
      console.log(`Unhandled event type ${event.type}`);
  }

  res.json({ received: true });
});

app.get('/cancel', (req, res) => {
  res.send('<h1>Payment canceled</h1><p><a href="/">Go back</a></p>');
});

app.get('/success', (req, res) => {
  res.send('<h1>Payment successful!</h1><p><a href="/">Go back</a></p>');
});

// Serve simple frontend
app.get('/', (req, res) => {
  res.send(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>Stripe Subscription Service</title>
      <script src="https://js.stripe.com/v3/"></script>
    </head>
    <body>
      <h1>Stripe Subscription Service</h1>
      <div id="app">
        <h2>Create Customer</h2>
        <input type="email" id="email" placeholder="Email">
        <input type="text" id="name" placeholder="Name">
        <button onclick="createCustomer()">Create Customer</button>
        
        <h2>Create Subscription</h2>
        <input type="text" id="customerId" placeholder="Customer ID">
        <select id="plan">
          <option value="price_1TmosPGjebCMY2Z1ut4zDTEt">Basic Plan - $9.99/month</option>
          <option value="price_1TmosQGjebCMY2Z1rrTx2ypT">Premium Plan - $19.99/month</option>
        </select>
        <button onclick="createSubscription()">Subscribe</button>
        
        <div id="result"></div>
      </div>
      
      <script>
        async function createCustomer() {
          const email = document.getElementById('email').value;
          const name = document.getElementById('name').value;
          
          const res = await fetch('/api/customers', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, name })
          });
          
          const data = await res.json();
          document.getElementById('customerId').value = data.id;
          document.getElementById('result').innerHTML = '<pre>' + JSON.stringify(data, null, 2) + '</pre>';
        }
        
        async function createSubscription() {
          const customerId = document.getElementById('customerId').value;
          const priceId = document.getElementById('plan').value;
          
          const res = await fetch('/api/create-checkout-session', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ customerId, priceId })
          });
          
          const data = await res.json();
          if (data.error) {
            document.getElementById('result').innerHTML = '<pre style="color:red">' + JSON.stringify(data, null, 2) + '</pre>';
          } else {
            window.location.href = data.url;
          }
        }
      </script>
    </body>
    </html>
  `);
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});