import express from 'express';
import cors from 'cors';
import Stripe from 'stripe';

const app = express();
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

// CORS - remplace par ton domaine en prod
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:5173'
}));

app.use(express.json());

// Health check
app.get('/health', (req, res) => {
  res.send('OK');
});

// Liste tous les produits Stripe
app.get('/api/products', async (req, res) => {
  try {
    const products = await stripe.products.list({
      active: true,
      expand: ['data.default_price']
    });

    const formattedProducts = products.data.map(product => ({
      id: product.id,
      name: product.name,
      description: product.description,
      images: product.images,
      price: product.default_price ? {
        id: product.default_price.id,
        amount: product.default_price.unit_amount,
        currency: product.default_price.currency
      } : null,
      metadata: product.metadata
    }));

    res.json({ products: formattedProducts });
  } catch (error) {
    console.error('Erreur products:', error);
    res.status(500).json({ error: error.message });
  }
});

// Récupère un produit par ID
app.get('/api/products/:id', async (req, res) => {
  try {
    const product = await stripe.products.retrieve(req.params.id, {
      expand: ['default_price']
    });

    res.json({
      product: {
        id: product.id,
        name: product.name,
        description: product.description,
        images: product.images,
        price: product.default_price ? {
          id: product.default_price.id,
          amount: product.default_price.unit_amount,
          currency: product.default_price.currency
        } : null,
        metadata: product.metadata
      }
    });
  } catch (error) {
    console.error('Erreur product:', error);
    res.status(500).json({ error: error.message });
  }
});

// Crée une session Stripe Checkout
app.post('/api/checkout', async (req, res) => {
  try {
    const { items, customerEmail } = req.body;
    
    // items = [{ priceId: 'price_xxx', quantity: 1 }, ...]
    const lineItems = items.map(item => ({
      price: item.priceId,
      quantity: item.quantity || 1
    }));

    const session = await stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      line_items: lineItems,
      mode: 'payment',
      customer_email: customerEmail || undefined,
      success_url: `${process.env.FRONTEND_URL}/confirmation?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${process.env.FRONTEND_URL}/shop`,
      shipping_address_collection: {
        allowed_countries: ['FR', 'BE', 'CH', 'LU', 'DE', 'IT', 'ES', 'NL']
      }
    });

    res.json({ url: session.url, sessionId: session.id });
  } catch (error) {
    console.error('Erreur checkout:', error);
    res.status(500).json({ error: error.message });
  }
});

// Récupère les détails d'une session (pour la page de confirmation)
app.get('/api/checkout/:sessionId', async (req, res) => {
  try {
    const session = await stripe.checkout.sessions.retrieve(req.params.sessionId, {
      expand: ['line_items', 'customer']
    });

    res.json({ session });
  } catch (error) {
    console.error('Erreur session:', error);
    res.status(500).json({ error: error.message });
  }
});

// Webhook Stripe (optionnel - pour les notifications)
app.post('/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
  const sig = req.headers['stripe-signature'];
  const endpointSecret = process.env.STRIPE_WEBHOOK_SECRET;

  try {
    const event = stripe.webhooks.constructEvent(req.body, sig, endpointSecret);

    if (event.type === 'checkout.session.completed') {
      const session = event.data.object;
      console.log('✅ Paiement réussi:', session.id);
      // Tu peux ajouter ici: envoi d'email, mise à jour BDD, etc.
    }

    res.json({ received: true });
  } catch (error) {
    console.error('Webhook error:', error);
    res.status(400).json({ error: error.message });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`🚀 Serveur démarré sur le port ${PORT}`);
});