/**
 * Example client for the standalone TTTC API server
 *
 * Usage:
 *   node examples/example-client.js
 */

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:8082';
const API_KEY = process.env.API_KEY || 'test-key';

// Example job request
// Note: All instruction fields are optional - if not provided, production-quality defaults will be used
const jobRequest = {
  data: [
    { id: "1", comment: "I really like the new features, but the performance could be better", interview: "user1" },
    { id: "2", comment: "The interface is confusing, needs better documentation", interview: "user2" },
    { id: "3", comment: "Great product overall, just wish it was faster", interview: "user1" },
    { id: "4", comment: "Documentation is lacking, hard to get started", interview: "user3" },
    { id: "5", comment: "Performance is excellent, but UI needs work", interview: "user2" },
  ],
  config: {
    title: "Product Feedback Analysis",
    description: "Analysis of user feedback on new product release",
    question: "What are the main themes in user feedback?",
    model: "gpt-4o",
    // Instructions are optional - omit them to use production defaults
    // Customize only if you need specific behavior
    instructions: {
      // All fields below are optional and will use defaults if not provided
      // systemInstructions: "You are analyzing user feedback on a software product.",
      // clusteringInstructions: "Group similar feedback together into logical topics.",
      // extractionInstructions: "Extract specific claims or opinions from each piece of feedback.",
      // dedupInstructions: "Remove duplicate or redundant claims, keeping the most representative ones.",
      // summariesInstructions: "Summarize each topic concisely.",
      // cruxInstructions: "Find controversial statements that divide participants.",
      outputLanguage: "en"
    },
    options: {
      cruxes: false,
      sortStrategy: "numPeople"
    }
  },
  webhookUrl: "https://webhook.site/your-unique-url", // Replace with your webhook URL
  clientJobId: `example-${Date.now()}`
};

async function submitJob() {
  console.log('Submitting job...');

  const response = await fetch(`${API_BASE_URL}/api/v1/jobs`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-API-Key': API_KEY
    },
    body: JSON.stringify(jobRequest)
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(`Failed to submit job: ${JSON.stringify(error)}`);
  }

  const result = await response.json();
  console.log('Job submitted:', result);
  return result.jobId;
}

async function checkStatus(jobId) {
  const response = await fetch(`${API_BASE_URL}/api/v1/jobs/${jobId}`, {
    headers: {
      'X-API-Key': API_KEY
    }
  });

  if (!response.ok) {
    throw new Error(`Failed to check status: ${response.statusText}`);
  }

  return await response.json();
}

async function getResult(jobId) {
  const response = await fetch(`${API_BASE_URL}/api/v1/jobs/${jobId}/result`, {
    headers: {
      'X-API-Key': API_KEY
    }
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(`Failed to get result: ${JSON.stringify(error)}`);
  }

  return await response.json();
}

async function pollUntilComplete(jobId, maxWaitMs = 300000) {
  const startTime = Date.now();
  const pollInterval = 5000; // 5 seconds

  console.log(`Polling job ${jobId} for completion...`);

  while (Date.now() - startTime < maxWaitMs) {
    const status = await checkStatus(jobId);
    console.log(`Status: ${status.status}${status.processingStep ? ` (${status.processingStep})` : ''} - Progress: ${status.progress || 0}%`);

    if (status.status === 'completed') {
      console.log('Job completed successfully!');
      return status;
    }

    if (status.status === 'failed') {
      throw new Error(`Job failed: ${status.error?.message}`);
    }

    await new Promise(resolve => setTimeout(resolve, pollInterval));
  }

  throw new Error('Timeout waiting for job completion');
}

async function main() {
  try {
    // Submit job
    const jobId = await submitJob();

    // Poll until complete
    await pollUntilComplete(jobId);

    // Get result
    console.log('\nFetching result...');
    const result = await getResult(jobId);

    console.log('\nAnalysis complete!');
    console.log(`Number of topics: ${result.tree?.length || 0}`);
    console.log('\nTopics:');
    result.tree?.forEach((topic, i) => {
      console.log(`  ${i + 1}. ${topic.topicName} (${topic.subtopics.length} subtopics)`);
    });

    console.log('\nFull result saved to result.json');
    const fs = require('fs');
    fs.writeFileSync('result.json', JSON.stringify(result, null, 2));

  } catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
  }
}

main();
