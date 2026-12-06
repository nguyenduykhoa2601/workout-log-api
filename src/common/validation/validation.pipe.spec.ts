import { describe, expect, it } from "bun:test";
import { type ValidationError } from "@nestjs/common";
import { flattenValidationErrors } from "./validation.pipe";

describe("flattenValidationErrors", () => {
  it("builds dotted and indexed paths for nested errors", () => {
    const errors: ValidationError[] = [
      {
        property: "entries",
        children: [
          {
            property: "0",
            children: [
              {
                property: "sets",
                children: [
                  {
                    property: "1",
                    children: [
                      {
                        property: "weight",
                        constraints: { min: "weight must not be less than 0" },
                        children: [],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
      { property: "userId", constraints: { isString: "userId must be a string" }, children: [] },
    ];

    expect(flattenValidationErrors(errors)).toEqual([
      { field: "entries[0].sets[1].weight", message: "weight must not be less than 0" },
      { field: "userId", message: "userId must be a string" },
    ]);
  });
});
