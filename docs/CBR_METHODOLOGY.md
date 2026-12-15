# CBR (Case-Based Reasoning) Methodology

This document describes the CBR model structure used in this project.

## Overview

CBR is a decision-support methodology that uses historical cases to make predictions for new scenarios.

## Data Structure

### Table 1: Broad Questions + Weights
A 2-row table:
- **Row 1**: Question texts (as column headers)
- **Row 2**: Weights (relative importance, sum to 100%)

Each broad question maps to one or more parameters.

### Table 2: Cases × Parameters
A matrix where:
- **Rows**: Customer profiles (historical cases)
- **Columns**: Parameters (decision factors)
- **Cells**: Normalized values (0-1 scale)
- **Outcome column**: Success (true) or failure (false) for each case

## CBR Process Steps

1. **Define Parameters (Vector)**: Identify critical decision factors
2. **Collect Cases**: Gather historical scenarios with known outcomes
3. **Pre-process/Standardize Data**: Normalize values to 0-1 scale
4. **Determine Parameter Weights**: Via expert interview or ML learning
5. **Validate Case Bank**: Ensure representative coverage
6. **Calculate Similarity**: Compare new case to historical cases using weighted distance
7. **Adopt Decision**: Recommend based on most similar cases

## Key Concepts

- **Parameters**: The features/attributes used to describe each case
- **Cases**: Historical examples with known outcomes
- **Weights**: Importance of each parameter in similarity calculation
- **Broad Questions**: High-level questions that map to underlying parameters
- **Normalized Values**: Values scaled to 0-1 range for fair comparison

## Similarity Calculation

The similarity between a new case and historical cases is calculated using weighted Euclidean distance:

```
similarity = 1 - sqrt(sum(weight_i * (new_value_i - case_value_i)^2))
```

Where weights are normalized to sum to 1.
